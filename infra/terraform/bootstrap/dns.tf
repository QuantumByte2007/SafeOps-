# Public DNS zone of the platform domain (CYBER-623). It lives here and not in the edge root because
# a recreated zone gets new name servers, which would break the delegation set at the registrar.
# Records and certificate belong to the edge root.

resource "aws_route53_zone" "main" {
  # checkov:skip=CKV2_AWS_38: DNSSEC needs a KMS key in us-east-1, the project account has a single Region
  # checkov:skip=CKV2_AWS_39: query logs need a log group in us-east-1, the project account has a single Region
  count = var.domain_name == "" ? 0 : 1

  name    = var.domain_name
  comment = "Public zone of the ${var.project} platform"

  depends_on = [aws_budgets_budget.monthly]

  lifecycle {
    prevent_destroy = true
  }
}
