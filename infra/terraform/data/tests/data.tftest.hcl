# No AWS access: the provider and the network state are mocked. Run with `terraform test`.

mock_provider "aws" {
  mock_data "aws_caller_identity" { defaults = { account_id = "111122223333" } }
  mock_data "aws_partition" { defaults = { partition = "aws" } }
  mock_data "aws_iam_policy_document" { defaults = { json = "{}" } }
  mock_resource "aws_db_instance" {
    defaults = {
      arn                = "arn:aws:rds:eu-north-1:111122223333:db:tiko"
      master_user_secret = [{ secret_arn = "arn:aws:secretsmanager:eu-north-1:111122223333:secret:rds-master" }]
    }
  }
  mock_resource "aws_iam_role" { defaults = { arn = "arn:aws:iam::111122223333:role/tiko-db-setup" } }
  mock_resource "aws_kms_key" { defaults = { arn = "arn:aws:kms:eu-north-1:111122223333:key/11111111-2222-3333-4444-555555555555" } }
}

override_data {
  target = data.terraform_remote_state.network
  values = { outputs = { vpc_id = "vpc-1", database_subnet_group_name = "tiko" } }
}

run "database_is_private_encrypted_and_backed_up" {
  assert {
    condition     = !aws_db_instance.postgres.publicly_accessible && aws_db_instance.postgres.storage_encrypted
    error_message = "the database must be private and encrypted"
  }
  assert {
    condition     = !aws_db_instance.postgres.multi_az && aws_db_instance.postgres.backup_retention_period >= 1
    error_message = "CYBER-625: single-AZ with backups"
  }
  assert {
    condition     = aws_db_instance.postgres.manage_master_user_password && aws_db_instance.postgres.password == null
    error_message = "the master password must stay out of the Terraform state"
  }
}

run "one_secret_per_service" {
  assert {
    condition     = toset(values(output.database_secret_names)) == toset(["tiko/db/platform", "tiko/db/queue", "tiko/db/appointments", "tiko/db/keycloak"])
    error_message = "CYBER-625: 4 databases, each with its own login"
  }
}

run "closed_until_the_cluster_exists" {
  assert {
    condition     = length(aws_vpc_security_group_ingress_rule.postgres_from_nodes) == 0 && length(aws_eks_pod_identity_association.setup_job) == 0
    error_message = "without a cluster nothing may reach the database"
  }
}

run "opens_to_the_nodes_only" {
  variables {
    eks_node_security_group_id = "sg-nodes"
    eks_cluster_name           = "tiko"
  }
  assert {
    condition     = aws_vpc_security_group_ingress_rule.postgres_from_nodes[0].referenced_security_group_id == "sg-nodes" && aws_vpc_security_group_ingress_rule.postgres_from_nodes[0].from_port == 5432
    error_message = "port 5432 must be open to the node security group only"
  }
}

run "backups_cannot_be_disabled" {
  command = plan
  variables { backup_retention_days = 0 }
  expect_failures = [var.backup_retention_days]
}
