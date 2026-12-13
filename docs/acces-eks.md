# Accès au cluster EKS

Livrable de A2-7 (CYBER-588). Le cluster est créé par `infra/terraform/platform`.

## Avant la première création

Vérifier les types de machines acceptés par le compte (lecture seule, sans frais) :

```powershell
aws ec2 describe-instance-types --filters "Name=free-tier-eligible,Values=true" --query "InstanceTypes[].InstanceType" --output table --profile tiko --region eu-north-1
```

`m7i-flex.large` doit être dans la liste. Sinon, changer `node_instance_types` dans `terraform.tfvars`.

## Autoriser son adresse IP

L'API Kubernetes n'accepte que les adresses publiques de l'équipe. Pour connaître la sienne :

```powershell
(Invoke-RestMethod https://checkip.amazonaws.com).Trim()
```

L'ajouter suivie de `/32` à `api_allowed_cidrs` dans `infra/terraform/platform/terraform.tfvars` (hors Git), puis
relancer `terraform apply`. Une connexion domestique change souvent d'adresse : si `kubectl` ne répond plus,
vérifier d'abord ce point.

## Se connecter

```powershell
aws eks update-kubeconfig --name tiko --region eu-north-1 --profile tiko
kubectl get nodes
```

Deux nœuds doivent être à l'état `Ready`.

L'identité AWS qui a lancé `terraform apply` administre le cluster. Les droits des autres membres sont définis
dans CYBER-631 et A3-4.

## Sans accès public

Argo CD, Grafana et la console Keycloak ne sont pas exposés sur Internet : on les ouvre avec
`kubectl port-forward` (CYBER-631).
