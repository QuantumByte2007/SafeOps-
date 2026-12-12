# security

CloudTrail, SES identity, S3 buckets for logs.

Jira: CYBER-624, CYBER-634, A2-6

Status: not started. The budget alerts (A2-1) live in `bootstrap`: they must exist before any other
resource and survive the destroy of the environment. GuardDuty is not available on the Free Plan of
the new AWS experience; the project account is already integrated with CloudTrail (event history).
