# Copy to terraform.tfvars (git-ignored) and put the public address of each member who uses kubectl.
# Yours: (Invoke-RestMethod https://checkip.amazonaws.com).Trim()
api_allowed_cidrs = ["203.0.113.10/32"]
