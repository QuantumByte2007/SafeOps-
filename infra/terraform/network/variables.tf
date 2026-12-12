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

variable "vpc_cidr" {
  description = "Address range of the VPC. Pods take their IPs from the private subnets (VPC CNI), so these are the largest."
  type        = string
  default     = "10.0.0.0/16"
}

variable "az_count" {
  description = "Number of availability zones (2 minimum: the load balancer and the RDS subnet group need two)"
  type        = number
  default     = 2

  validation {
    condition     = var.az_count >= 2 && var.az_count <= 3
    error_message = "az_count must be 2 or 3."
  }
}

variable "enable_flow_logs" {
  description = "Send VPC Flow Logs to CloudWatch Logs (billed per GB ingested: off by default, A2-3 'if the budget allows')"
  type        = bool
  default     = false
}

variable "flow_logs_retention_days" {
  description = "Retention of the flow logs in CloudWatch Logs, in days"
  type        = number
  default     = 7
}
