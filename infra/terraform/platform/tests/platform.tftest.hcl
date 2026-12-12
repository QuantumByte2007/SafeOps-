# No AWS access: the provider and the network state are mocked. Run with `terraform test`.

mock_provider "aws" {
  mock_data "aws_caller_identity" {
    defaults = { account_id = "111122223333", arn = "arn:aws:sts::111122223333:assumed-role/tester/session" }
  }
  mock_data "aws_partition" { defaults = { partition = "aws", dns_suffix = "amazonaws.com" } }
  mock_data "aws_iam_session_context" { defaults = { issuer_arn = "arn:aws:iam::111122223333:role/tester" } }
  mock_data "aws_iam_policy_document" { defaults = { json = "{}" } }
}

mock_provider "tls" {}
mock_provider "time" {}

override_data {
  target = data.terraform_remote_state.network
  values = { outputs = { vpc_id = "vpc-1", private_subnet_ids = ["subnet-1", "subnet-2"] } }
}

variables {
  api_allowed_cidrs = ["203.0.113.10/32"]
}

run "images_cannot_be_overwritten" {
  command = plan
  assert {
    condition     = length(aws_ecr_repository.image) == 10 && alltrue([for r in aws_ecr_repository.image : r.image_tag_mutability == "IMMUTABLE" && r.image_scanning_configuration[0].scan_on_push])
    error_message = "A2-5: 9 services and the frontend, immutable tags, scanned on push"
  }
  assert {
    condition     = aws_ecr_repository.image["api-gateway"].name == "tiko/api-gateway"
    error_message = "the manifests expect <registry>/tiko/<service>"
  }
}

run "pod_volumes_are_encrypted" {
  command = plan
  assert {
    condition     = aws_ebs_encryption_by_default.this.enabled
    error_message = "the EBS driver creates volumes in clear without this setting"
  }
}

run "api_is_never_open_to_everyone" {
  command = plan
  variables { api_allowed_cidrs = ["0.0.0.0/0"] }
  expect_failures = [var.api_allowed_cidrs]
}

run "api_needs_an_address" {
  command = plan
  variables { api_allowed_cidrs = [] }
  expect_failures = [var.api_allowed_cidrs]
}

run "api_is_not_opened_in_two_halves" {
  command = plan
  variables { api_allowed_cidrs = ["0.0.0.0/1", "128.0.0.0/1"] }
  expect_failures = [var.api_allowed_cidrs]
}

run "node_count_is_limited" {
  command = plan
  variables { node_count = 10 }
  expect_failures = [var.node_count]
}
