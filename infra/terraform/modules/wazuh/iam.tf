# Story CYBER-633 - owner: Hiba
# Instance role: SSM Session Manager (no SSH) and write-only access to the two Wazuh secrets, so the
# passwords generated at install time go straight to Secrets Manager and never through Terraform.

data "aws_iam_policy_document" "assume_ec2" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "wazuh" {
  name               = "${var.name_prefix}-instance"
  assume_role_policy = data.aws_iam_policy_document.assume_ec2.json
  tags               = local.tags
}

resource "aws_iam_role_policy_attachment" "ssm_core" {
  role       = aws_iam_role.wazuh.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

data "aws_iam_policy_document" "write_secrets" {
  statement {
    sid       = "WriteGeneratedPasswords"
    actions   = ["secretsmanager:PutSecretValue", "secretsmanager:DescribeSecret"]
    resources = [aws_secretsmanager_secret.credentials.arn, aws_secretsmanager_secret.agent_enrollment.arn]
  }

  dynamic "statement" {
    for_each = var.kms_key_arn == null ? [] : [var.kms_key_arn]
    content {
      sid       = "EncryptWithCustomerKey"
      actions   = ["kms:GenerateDataKey", "kms:Encrypt"]
      resources = [statement.value]
    }
  }
}

resource "aws_iam_role_policy" "write_secrets" {
  name   = "write-wazuh-secrets"
  role   = aws_iam_role.wazuh.id
  policy = data.aws_iam_policy_document.write_secrets.json
}

resource "aws_iam_instance_profile" "wazuh" {
  name = "${var.name_prefix}-instance"
  role = aws_iam_role.wazuh.name
  tags = local.tags
}
