# Story CYBER-633 - owner: Hiba
# Empty Secrets Manager shells. Terraform never holds a value: the instance writes them at the end of the
# install (user data), so nothing secret is in the code or in the Terraform state.
#   credentials       {"wazuh_passwords": "<content of wazuh-passwords.txt>"}  -> admins only (indexer admin, API users)
#   agent_enrollment  {"password": "<agent enrollment password>"}               -> read by External Secrets for the agents
# Two secrets so that the cluster (External Secrets) can read the enrollment password without seeing admin passwords.

resource "aws_secretsmanager_secret" "credentials" {
  #checkov:skip=CKV2_AWS_57:A Secrets Manager rotation cannot change the password inside Wazuh (needs wazuh-passwords-tool on the instance); rotation is a documented follow-up.
  name                    = "${var.name_prefix}/credentials"
  description             = "Wazuh admin passwords (indexer, dashboard, API), written by the instance at install time."
  kms_key_id              = var.kms_key_arn
  recovery_window_in_days = var.secret_recovery_window_days
  tags                    = local.tags
}

resource "aws_secretsmanager_secret" "agent_enrollment" {
  #checkov:skip=CKV2_AWS_57:A Secrets Manager rotation cannot change the password inside Wazuh (needs wazuh-passwords-tool on the instance); rotation is a documented follow-up.
  name                    = "${var.name_prefix}/agent-enrollment"
  description             = "Wazuh agent enrollment password (authd.pass), written by the instance at install time."
  kms_key_id              = var.kms_key_arn
  recovery_window_in_days = var.secret_recovery_window_days
  tags                    = local.tags
}
