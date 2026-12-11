terraform {
  # 1.10+: native S3 state locking (use_lockfile), no DynamoDB table
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # This root creates the bucket that holds every other state, so its own state starts local
  # (terraform.tfstate, git-ignored). See README.md to move it into the bucket afterwards.
}
