#!/usr/bin/env bash
# Creates and destroys the billed part of the environment (A2-9, CYBER-624). See docs/couts.md.
#   bash infra/terraform/session.sh up      network, EKS and ECR, database, public HTTPS address, Argo CD
#   bash infra/terraform/session.sh down    everything but bootstrap, then `check`
#   bash infra/terraform/session.sh check   what is billed right now (read-only)
# `up` and `down` ask for a confirmation; --yes skips it.
set -Eeuo pipefail
export MSYS_NO_PATHCONV=1 # Git Bash on Windows: keep /aws/... names as they are

cd "$(dirname "$0")"

project=tiko
region=eu-north-1
roots=(network platform data edge gitops) # creation order, destroyed in reverse
domain=maw3id.lat                         # same as edge/variables.tf
setup_job=../gitops/platform/db-setup
log_group=/aws/eks/$project/cluster

export AWS_REGION=$region AWS_PAGER=""
if [ -z "${AWS_PROFILE:-}${AWS_ACCESS_KEY_ID:-}" ]; then export AWS_PROFILE=$project; fi

step() { printf '\n==> %s\n' "$*"; }
die() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
# the Windows AWS CLI ends its lines with CRLF
awstext() { aws "$@" --output text | tr -d '\r'; }

confirm() { # <question>
  [ "$assume_yes" = 1 ] && return
  local answer
  read -r -p "$1 Type yes to continue: " answer || true
  [ "$answer" = yes ] || die "cancelled, nothing was changed"
}

preflight() {
  local tool account
  for tool in "$@"; do command -v "$tool" >/dev/null || die "$tool is not installed"; done
  account=$(awstext sts get-caller-identity --query Account) ||
    die "no AWS session. Sign in with: aws login --profile ${AWS_PROFILE:-$project}"
  [ -f backend.hcl ] || die "backend.hcl is missing: apply bootstrap first (bootstrap/README.md)"
  grep -q -- "-tfstate-$account\"" backend.hcl ||
    die "this AWS session is on another account than backend.hcl: check AWS_PROFILE"
}

# A home connection often changes its address, and the Kubernetes API only accepts those of terraform.tfvars.
# Blocks larger than /32 are not compared: the answer of the cluster decides.
check_address() { # <what to do after the correction>
  local address
  address=$(curl -fsS --max-time 10 https://checkip.amazonaws.com | tr -d '\r\n') || return 0
  grep -v '^ *#' platform/terraform.tfvars | grep -oE '[0-9.]+/[0-9]+' >"$work/blocks" || true
  if grep -qxF "$address/32" "$work/blocks" || grep -qvE '/32$' "$work/blocks"; then return 0; fi
  die "your public address is now $address, which is not in platform/terraform.tfvars. Put $address/32 there, then $1"
}

# kubectl only ever sees this temporary file, so the contexts of the machine are never used
use_cluster() {
  KUBECONFIG=$work/kubeconfig
  if command -v cygpath >/dev/null; then KUBECONFIG=$(cygpath -m "$KUBECONFIG"); fi
  export KUBECONFIG
  aws eks update-kubeconfig --name "$project" --region "$region" --kubeconfig "$KUBECONFIG" >/dev/null
  kubectl get nodes --request-timeout=30s >/dev/null ||
    die "the Kubernetes API does not answer. If your address changed since the last apply, run: terraform -chdir=infra/terraform/platform apply, then this command again. See docs/acces-eks.md"
}

init_roots() {
  local root
  for root in "${roots[@]}"; do
    step "terraform init: $root"
    terraform -chdir="$root" init -input=false -backend-config=../backend.hcl
  done
}

# ---------------------------------------------------------------- up

up() {
  preflight terraform aws kubectl
  [ -f platform/terraform.tfvars ] ||
    die "platform/terraform.tfvars is missing: copy example.tfvars and put your public address (docs/acces-eks.md)"
  if grep -q '^[^#]*203\.0\.113\.' platform/terraform.tfvars; then
    die "platform/terraform.tfvars still has the example address: put your public address (docs/acces-eks.md)"
  fi
  check_address "run up again"
  confirm "This creates resources billed by the hour (docs/couts.md) on the account of ${AWS_PROFILE:-the current keys}."

  init_roots # downloads done before anything is billed
  trap 'echo "The creation stopped. What exists is billed: run up again, or down." >&2' ERR

  step "network"
  terraform -chdir=network apply -input=false -auto-approve
  step "platform: EKS and ECR, about 15 minutes"
  terraform -chdir=platform apply -input=false -auto-approve
  use_cluster
  kubectl wait --for=condition=Ready nodes --all --timeout=5m

  step "data: RDS, about 10 minutes"
  local cluster nodes_sg
  cluster=$(terraform -chdir=platform output -raw cluster_name)
  nodes_sg=$(terraform -chdir=platform output -raw node_security_group_id)
  terraform -chdir=data apply -input=false -auto-approve \
    -var "eks_cluster_name=$cluster" -var "eks_node_security_group_id=$nodes_sg"

  step "databases of the services"
  kubectl -n db-setup delete job db-setup --ignore-not-found # a job cannot be changed, only run again
  kubectl apply -k "$setup_job"
  if ! kubectl -n db-setup wait --for=condition=complete job/db-setup --timeout=11m; then
    kubectl -n db-setup logs job/db-setup --all-containers --tail=50 || true
    die "the databases were not created. The environment is billed: fix and run up again, or run down"
  fi

  if [ -n "$(awstext acm list-certificates --certificate-statuses ISSUED --query "CertificateSummaryList[?DomainName=='$domain'].DomainName")" ]; then
    step "edge: HTTPS, WAF and DNS, about 5 minutes"
    terraform -chdir=edge apply -input=false -auto-approve
  else
    step "edge skipped: the certificate of $domain is not issued yet (bootstrap/README.md, Domain). Run up again once it is"
  fi

  # last: what Argo CD deploys needs the databases and the target groups
  step "gitops: Argo CD"
  terraform -chdir=gitops apply -input=false -auto-approve

  step "ready. Connect with: $(terraform -chdir=platform output -raw kubeconfig_command)"
  echo "Billed until you run: bash infra/terraform/session.sh down"
}

# ---------------------------------------------------------------- down

# Load balancers and volumes are created by Kubernetes, not by Terraform: once the cluster is gone nobody
# deletes them, they stay billed and block the deletion of the VPC.
clean_cluster() {
  local kind namespace name
  use_cluster

  # Argo CD first, otherwise it puts back what is deleted next. Then the bindings to the load balancer, while
  # their controller still runs: without it they can never be deleted, nor their namespace.
  for kind in applicationsets.argoproj.io applications.argoproj.io targetgroupbindings.elbv2.k8s.aws; do
    if [ -n "$(kubectl get crd "$kind" --ignore-not-found -o name)" ]; then
      kubectl delete "$kind" --all -A --timeout=5m
    fi
  done

  kubectl delete ingress --all -A --timeout=5m
  kubectl get services -A -o jsonpath='{range .items[?(@.spec.type=="LoadBalancer")]}{.metadata.namespace}{" "}{.metadata.name}{"\n"}{end}' |
    while read -r namespace name; do
      kubectl -n "$namespace" delete service "$name" --timeout=5m </dev/null
    done

  # a volume in use cannot be deleted: delete the whole namespace, pods included
  kubectl get pvc -A -o jsonpath='{range .items[*]}{.metadata.namespace}{"\n"}{end}' | sort -u |
    while read -r namespace; do
      case $namespace in kube-* | default) kubectl -n "$namespace" delete pvc --all --timeout=5m </dev/null ;;
      *) kubectl delete namespace "$namespace" --timeout=5m </dev/null ;; esac
    done
  if [ -n "$(kubectl get pv -o name)" ]; then kubectl wait --for=delete pv --all --timeout=5m; fi
}

down() {
  preflight terraform aws kubectl
  confirm "This destroys the cluster, the images and the database with their data. Bootstrap stays."

  init_roots
  trap 'echo "The destruction stopped: what remains is still billed. Fix the error and run down again (SKIP_KUBERNETES=1 skips the Kubernetes cleanup)." >&2' ERR

  if [ "${SKIP_KUBERNETES:-0}" = 1 ]; then
    step "Kubernetes cleanup skipped: check the load balancers and the volumes at the end"
    # these go away with the cluster, which Terraform may not reach
    local release
    for release in edge/helm_release.controller gitops/helm_release.applications gitops/helm_release.argocd; do
      if [[ "$(terraform -chdir="${release%%/*}" state list)" == *"${release#*/}"* ]]; then
        terraform -chdir="${release%%/*}" state rm "${release#*/}"
      fi
    done
  elif [ "$(awstext eks list-clusters --query "contains(clusters, '$project')")" = True ]; then
    step "load balancers and volumes created by Kubernetes"
    # not `clean_cluster || ...`: bash would then ignore the errors inside the function
    check_address "run: terraform -chdir=infra/terraform/platform apply, then down again"
    clean_cluster
  fi

  local i root state
  for ((i = ${#roots[@]} - 1; i >= 0; i--)); do
    root=${roots[i]}
    step "destroy: $root"
    state=$(terraform -chdir="$root" state list)
    if [ -z "$state" ]; then echo "nothing to destroy"; continue; fi
    terraform -chdir="$root" destroy -input=false -auto-approve
  done

  # EKS can write its last logs after Terraform deleted the group: it comes back and blocks the next `up`
  if [ -n "$(awstext logs describe-log-groups --log-group-name-prefix "$log_group" --query 'logGroups[].logGroupName')" ]; then
    aws logs delete-log-group --log-group-name "$log_group"
  fi

  trap - ERR
  check
}

# ---------------------------------------------------------------- check

check() {
  preflight aws
  step "billed resources in $region, bootstrap excepted"
  local remaining=0
  look() { # <label> <aws arguments>
    local label=$1 found
    shift
    found=$(awstext "$@") || die "cannot read: $label. The check is not complete"
    found=$(tr -s '\t\n' '  ' <<<"$found" | sed 's/^ *//; s/ *$//')
    if [ -z "$found" ] || [ "$found" = None ]; then
      printf 'ok      %s\n' "$label"
    else
      printf 'BILLED  %s: %s\n' "$label" "$found"
      remaining=1
    fi
  }
  look "EKS clusters" eks list-clusters --query 'clusters[]'
  look "EC2 instances" ec2 describe-instances --filters Name=instance-state-name,Values=pending,running,stopping,stopped \
    --query 'Reservations[].Instances[].InstanceId'
  look "NAT gateways" ec2 describe-nat-gateways --filter Name=state,Values=pending,available,deleting --query 'NatGateways[].NatGatewayId'
  look "Elastic IPs" ec2 describe-addresses --query 'Addresses[].PublicIp'
  look "load balancers (ALB, NLB)" elbv2 describe-load-balancers --query 'LoadBalancers[].LoadBalancerName'
  look "load balancers (classic)" elb describe-load-balancers --query 'LoadBalancerDescriptions[].LoadBalancerName'
  look "WAF" wafv2 list-web-acls --scope REGIONAL --query 'WebACLs[].Name'
  look "EBS volumes" ec2 describe-volumes --query 'Volumes[].VolumeId'
  look "EBS snapshots" ec2 describe-snapshots --owner-ids self --query 'Snapshots[].SnapshotId'
  look "RDS instances" rds describe-db-instances --query 'DBInstances[].DBInstanceIdentifier'
  look "RDS snapshots" rds describe-db-snapshots --snapshot-type manual --query 'DBSnapshots[].DBSnapshotIdentifier'
  look "secrets" secretsmanager list-secrets --query 'SecretList[].Name'
  look "ECR repositories" ecr describe-repositories --query 'repositories[].repositoryName'
  look "EKS logs" logs describe-log-groups --log-group-name-prefix "$log_group" --query 'logGroups[].logGroupName'

  if [ "$remaining" = 1 ]; then
    printf '\nResources are still billed. Outside a session, delete them: bash infra/terraform/session.sh down\n'
    return 1
  fi
  printf '\nNothing is billed by the hour any more. Only bootstrap and security remain.\n'
}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

assume_yes=0
[ "${2:-}" = --yes ] && assume_yes=1
case "${1:-}" in
  up | down | check) "$1" ;;
  *) sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
