# Copy to terraform.tfvars (git-ignored) and put the team's addresses.
budget_alert_emails = ["you@example.com", "teammate@example.com"]

# 100 USD of credits are shared by the two projects of the account.
# A2-1 test: set 1 here, apply, wait for the e-mail, then set the real amount back and apply again.
monthly_budget_usd = 50
