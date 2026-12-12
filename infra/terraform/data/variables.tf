variable "region" {
  description = "Region of the Tiko project account (AWS Settings > Project > Overview > Region)"
  type        = string
  default     = "eu-north-1"
}

variable "project" {
  description = "Value of the project tag and prefix of resource names"
  type        = string
  default     = "tiko"
}

variable "owner" {
  description = "Value of the owner tag"
  type        = string
  default     = "maryam"
}

variable "env" {
  description = "Value of the env tag"
  type        = string
  default     = "dev"
}

variable "eks_node_security_group_id" {
  description = "Security group of the EKS nodes (platform root), the only source allowed on port 5432. Null: the database accepts no connection."
  type        = string
  default     = null
}

variable "eks_cluster_name" {
  description = "Name of the EKS cluster (platform root), to give the setup job its IAM role. Null: the association is not created."
  type        = string
  default     = null
}

variable "instance_class" {
  description = "RDS instance class. Free Plan accounts are reported to accept micro sizes only."
  type        = string
  default     = "db.t4g.micro"
}

variable "backup_retention_days" {
  description = "Days of automated backups. Free Plan accounts are reported to refuse more than 1 (FreeTierRestrictionError)."
  type        = number
  default     = 1

  validation {
    condition     = var.backup_retention_days >= 1 && var.backup_retention_days <= 35
    error_message = "backup_retention_days must be between 1 and 35: CYBER-625 requires backups."
  }
}

variable "databases" {
  description = "One database and one limited user per service. The key names the secret: <project>/db/<key>."
  type = map(object({
    name = string
    user = string
  }))
  default = {
    platform     = { name = "platform", user = "platform" } # organization-service
    queue        = { name = "tiko", user = "tiko" }         # queue-service, its database has always been named tiko
    appointments = { name = "appointments", user = "appointments" }
    keycloak     = { name = "keycloak", user = "keycloak" }
  }
}
