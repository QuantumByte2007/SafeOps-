#!/usr/bin/env bash
# Runs in the aws-cli image. Finds the RDS instance, reads its master login and the login of each service
# in Secrets Manager, and leaves them in /work (memory only) for create-databases.sh.
# A service secret that is still empty gets a generated password; an existing password is kept.
set -Eeuo pipefail
umask 077

: "${DB_INSTANCE:?}" "${SECRET_PREFIX:?}" "${DATABASES:?}"

instance=$(aws rds describe-db-instances --db-instance-identifier "$DB_INSTANCE" --query 'DBInstances[0]' --output json)
host=$(jq -er '.Endpoint.Address' <<<"$instance")
port=$(jq -er '.Endpoint.Port' <<<"$instance")
master_secret=$(jq -er '.MasterUserSecret.SecretArn' <<<"$instance")

aws secretsmanager get-secret-value --secret-id "$master_secret" --query SecretString --output text |
  jq -er --arg host "$host" --arg port "$port" \
    '@sh "export PGHOST=\($host) PGPORT=\($port) PGUSER=\(.username) PGPASSWORD=\(.password)"' >/work/master.env

# DATABASES: one "<secret key>:<database>:<user>" per word
for entry in $DATABASES; do
  IFS=: read -r key name user <<<"$entry"
  secret="$SECRET_PREFIX/$key"

  if ! current=$(aws secretsmanager get-secret-value --secret-id "$secret" --query SecretString --output text 2>/work/error); then
    # an empty shell has no value yet; anything else (access denied, missing secret) must stop the job
    grep -q "can't find the specified secret value" /work/error || { cat /work/error >&2; exit 1; }
    current='{}'
  fi

  password=$(jq -r '.password // empty' <<<"$current")
  [ -n "$password" ] || password=$(head -c 32 /dev/urandom | od -An -vtx1 | tr -d ' \n')

  login=$(jq -nc --arg host "$host" --argjson port "$port" --arg dbname "$name" --arg username "$user" --arg password "$password" \
    '{engine: "postgres", host: $host, port: $port, dbname: $dbname, username: $username, password: $password}')
  if [ "$(jq -cS . <<<"$current")" != "$(jq -cS . <<<"$login")" ]; then
    # through a file: an argument would be visible in the process list
    printf '%s' "$login" >/work/login.json
    aws secretsmanager put-secret-value --secret-id "$secret" --secret-string file:///work/login.json >/dev/null
    rm /work/login.json
    echo "$secret: written"
  else
    echo "$secret: unchanged"
  fi

  jq -r '@sh "export APP_DB_NAME=\(.dbname) APP_DB_USER=\(.username) APP_DB_PASSWORD=\(.password)"' <<<"$login" >"/work/$key.db.env"
done
