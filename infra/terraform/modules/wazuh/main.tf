# Story CYBER-633 - owner: Hiba
# Wazuh single node (manager + indexer + dashboard) on a private EC2 instance, reached by the agents through
# an internal NLB (1514 events, 1515 enrollment). Admin access only through SSM Session Manager.

data "aws_region" "current" {}

# Latest Amazon Linux 2023 AMI (supported by the Wazuh installer). Ignored after creation (see lifecycle) so a
# new AMI does not replace the instance and wipe the indexer.
data "aws_ssm_parameter" "al2023" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

locals {
  tags = merge(var.tags, {
    "Story"     = "CYBER-633"
    "Component" = "wazuh"
  })

  # 1514: agent events, 1515: agent enrollment. 55000 (API) and 443 (dashboard) are never exposed.
  agent_ports = {
    events     = 1514
    enrollment = 1515
  }

  wazuh_major = join(".", slice(split(".", var.wazuh_version), 0, 2))
}

# ------------------------------------------------------------------ EC2 instance
resource "aws_instance" "wazuh" {
  ami                         = nonsensitive(data.aws_ssm_parameter.al2023.value)
  instance_type               = var.instance_type
  subnet_id                   = var.private_subnet_ids[0]
  vpc_security_group_ids      = [aws_security_group.instance.id]
  iam_instance_profile        = aws_iam_instance_profile.wazuh.name
  associate_public_ip_address = false
  # No key pair and no port 22: shell access only through SSM Session Manager.
  key_name      = null
  monitoring    = true
  ebs_optimized = true

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required" # IMDSv2 only
    http_put_response_hop_limit = 1
    instance_metadata_tags      = "disabled"
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_size_gb
    encrypted             = true
    kms_key_id            = var.kms_key_arn
    delete_on_termination = true
  }

  user_data = templatefile("${path.module}/templates/user_data.sh.tftpl", {
    region                 = data.aws_region.current.region
    wazuh_major            = local.wazuh_major
    wazuh_version          = var.wazuh_version
    install_script_sha256  = var.wazuh_install_script_sha256
    credentials_secret_arn = aws_secretsmanager_secret.credentials.arn
    enrollment_secret_arn  = aws_secretsmanager_secret.agent_enrollment.arn
  })

  tags        = merge(local.tags, { "Name" = "${var.name_prefix}-manager" })
  volume_tags = merge(local.tags, { "Name" = "${var.name_prefix}-manager" })

  lifecycle {
    # A new AMI or a new user data must not replace a running manager (its data lives on the root volume).
    # To reinstall, taint the instance on purpose.
    ignore_changes = [ami, user_data]
  }
}
