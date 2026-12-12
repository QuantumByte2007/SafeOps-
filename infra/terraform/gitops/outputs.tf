
output "argocd_namespace" {
  value = helm_release.argocd.namespace
}

output "argocd_release_name" {
  value = helm_release.argocd.name
}

output "argocd_access_command" {
  value = "kubectl port-forward svc/argocd-server -n argocd 8080:443"
}
