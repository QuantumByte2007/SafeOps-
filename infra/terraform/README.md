# tiko-infra

Terraform for the Tiko AWS environment (EKS, RDS, network, edge, security).
Created for jury sessions and destroyed afterwards to control cost.

## Rules
- No secret value in Git. Secrets live in AWS Secrets Manager; Terraform only creates the empty shell.
- Changes go through pull requests. Only one pipeline (or one person) runs `terraform apply`.
- State is remote (S3 + locking). Never commit `*.tfstate` or `*.tfvars`.
- The environment must be destroyable: test `destroy` early (CYBER-624).

## Layout
Each folder is one Terraform root. See its README for scope and linked Jira tickets.
Order of creation: bootstrap, network, platform, data, edge, security, wazuh.

## Open decisions (see the team guide)
Region, domain name, Cosign mode, node sizing, Wazuh sizing.
