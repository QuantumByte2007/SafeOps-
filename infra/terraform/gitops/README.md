# gitops

Installs Argo CD in the cluster. Argo CD then deploys what it finds in `infra/gitops`.

Jira: A3-2 (CYBER-592), used by CYBER-629

Status: written, not applied yet. Needs the platform root.

## What it creates

- Argo CD v3.5.9 (chart `argo-cd` 10.11.7) in the namespace `argocd`, one replica of each component.
- No public address: `kubectl port-forward` only (CYBER-631).

Nothing is deployed by itself: the `Application` objects of `infra/gitops` must then be applied, once their
placeholders are replaced, for example `kubectl apply -f infra/gitops/observability/argocd/`.

## Run it

`session.sh up` applies it last, after the databases and the public entrance (see `docs/couts.md`). Alone:

```sh
cd infra/terraform/gitops
terraform init -backend-config=../backend.hcl
terraform plan
terraform apply
```

It talks to the Kubernetes API: the public address of the machine must be allowed (`docs/acces-eks.md`).

## Access

`terraform output argocd_access_command`, then https://localhost:8080, user `admin`. Password:
`kubectl -n argocd get secret argocd-initial-admin-secret -o jsonpath='{.data.password}'`, encoded in base64.

## Test

`terraform test`, after `terraform init -backend=false`: no AWS account needed.
