# A2-1 (CYBER-582, CYBER-624): budget alerts, active before any other resource.
# Every other resource of this root depends on this budget, so Terraform creates it first; the other
# roots need the state bucket of this root, so they always come after it.
#
# Alerts only warn, with a delay (billing is not real time): they stop nothing. Destroying the
# environment after each session (A2-9) stays the real safeguard. A spend limit that pauses the
# project exists only on the Paid Plan (AWS Settings), not in Terraform.

resource "aws_budgets_budget" "monthly" {
  name         = "${var.project}-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Usage paid by the Free Tier credits still counts: without this, credits bring the cost to
  # zero and no alert would ever fire while the credits are being used up.
  cost_types {
    include_credit = false
    include_refund = false
  }

  dynamic "notification" {
    for_each = var.budget_alert_thresholds

    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = var.budget_alert_emails
    }
  }
}
