# Story CYBER-633 - owner: Hiba
# Provider requirements. The provider itself (region, credentials, default tags) is configured by the
# calling root module (infra/terraform/wazuh), never here.
terraform {
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = ">= 6.0, < 7.0"
    }
  }
}
