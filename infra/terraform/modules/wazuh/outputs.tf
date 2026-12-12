# Story CYBER-633 - owner: Hiba
# No secret value is output: the secrets are written by the instance, only their ARNs / names are exposed.

output "nlb_dns_name" {
  description = "DNS name of the internal NLB. Put it in infra/gitops/security/wazuh-agent (WAZUH_MANAGER_SERVER)."
  value       = aws_lb.wazuh.dns_name
}

output "instance_id" {
  description = "Instance id of the Wazuh manager, for SSM sessions and port forwarding."
  value       = aws_instance.wazuh.id
}

output "security_group_id" {
  description = "Security group of the Wazuh instance."
  value       = aws_security_group.instance.id
}

output "nlb_security_group_id" {
  description = "Security group of the NLB (allows 1514/1515 from the EKS nodes)."
  value       = aws_security_group.nlb.id
}

output "credentials_secret_arn" {
  description = "ARN of the secret holding the Wazuh admin passwords (admins only)."
  value       = aws_secretsmanager_secret.credentials.arn
}

output "agent_enrollment_secret_name" {
  description = "Name of the secret holding the agent enrollment password (read by External Secrets)."
  value       = aws_secretsmanager_secret.agent_enrollment.name
}
