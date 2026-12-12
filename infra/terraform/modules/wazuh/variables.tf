# Story CYBER-633 - owner: Hiba
# Inputs of the Wazuh module. Network values come from the network root (Maryam, CYBER-623) and the
# node security group from the EKS cluster: nothing is looked up or invented here.

variable "name_prefix" {
  description = "Prefix for every resource name (and the Secrets Manager secret names)."
  type        = string
  default     = "tiko-wazuh"

  validation {
    condition     = can(regex("^[a-z0-9-]{3,20}$", var.name_prefix))
    error_message = "name_prefix: 3 to 20 characters, lower case letters, digits and dashes (NLB names are limited to 32)."
  }
}

variable "vpc_id" {
  description = "VPC of the EKS cluster (output of the network root)."
  type        = string
}

variable "private_subnet_ids" {
  description = "Private subnets (no route to an internet gateway) for the internal NLB, one per zone. The instance goes in the first one."
  type        = list(string)

  validation {
    condition     = length(var.private_subnet_ids) >= 1
    error_message = "At least one private subnet is required (two, in two zones, for a highly available NLB)."
  }
}

variable "eks_node_security_group_id" {
  description = "Security group of the EKS nodes. The Wazuh agents run on the nodes (DaemonSet, VPC CNI), so their traffic comes from it."
  type        = string
}

variable "instance_type" {
  description = <<-EOT
    EC2 type of the single-node Wazuh (manager + indexer + dashboard). t3.large (2 vCPU, 8 GiB) is the smallest size
    that fits the all-in-one: the indexer (OpenSearch) alone takes 4 GiB of heap and the installer refuses less than
    4 GiB of RAM. Enough for the jury demo (one agent per node, a few nodes). Use m7i.xlarge or more for real load.
  EOT
  type        = string
  default     = "t3.large"
}

variable "root_volume_size_gb" {
  description = "Size of the encrypted gp3 root volume (indexer data, alerts). 50 GiB holds a few weeks of alerts for a few agents."
  type        = number
  default     = 50

  validation {
    condition     = var.root_volume_size_gb >= 30
    error_message = "The Wazuh all-in-one needs at least 30 GiB."
  }
}

variable "kms_key_arn" {
  description = "Optional customer managed KMS key for the EBS volume and the secrets. null = AWS managed keys (aws/ebs, aws/secretsmanager)."
  type        = string
  default     = null
}

variable "wazuh_version" {
  description = "Wazuh version installed by user data. Must match the version written inside the installer (checked at boot)."
  type        = string
  default     = "4.14.11"
}

variable "wazuh_install_script_sha256" {
  description = <<-EOT
    SHA-256 of https://packages.wazuh.com/<major.minor>/wazuh-install.sh for wazuh_version. That URL always serves the
    latest patch: when Wazuh publishes a new one, the check fails at boot instead of installing an untested version.
    Update both values together.
  EOT
  type        = string
  default     = "562387455e91b7bad06e7cb6fb21fc1cc3666c7e4dce7500c93c5286785ebf35"
}

variable "https_egress_cidr_blocks" {
  description = <<-EOT
    Destinations allowed for outbound HTTPS from the instance: packages.wazuh.com, the Amazon Linux repositories,
    SSM and Secrets Manager. Default: anywhere, through the NAT gateway of the network root (assumption). With VPC
    endpoints for SSM / Secrets Manager / S3 and a proxy for the rest, narrow it to those CIDRs.
  EOT
  type        = list(string)
  default     = ["0.0.0.0/0"]
}

variable "secret_recovery_window_days" {
  description = "Recovery window of the Secrets Manager secrets. 0 deletes at once (lets the environment be destroyed and recreated with the same names)."
  type        = number
  default     = 7
}

variable "nlb_access_logs_bucket" {
  description = "Optional S3 bucket (from the security root, CYBER-634) for the NLB access logs. null = no access logs."
  type        = string
  default     = null
}

variable "tags" {
  description = "Tags added to every resource (on top of the provider default_tags)."
  type        = map(string)
  default     = {}
}
