# tiko-gitops

Desired state of the EKS cluster, read by Argo CD.

## Rules
- Argo CD pulls from this repo. CI only edits image tags here; it never holds a cluster key.
- No secret value in Git. Secrets come from AWS Secrets Manager through External Secrets.
- Images must be signed (Kyverno refuses unsigned ones).
- Admin tools (Argo CD, Grafana, Keycloak admin) are not exposed on the public ALB.

## Layout
- apps/
- platform/
- observability/
