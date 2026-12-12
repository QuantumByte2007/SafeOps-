resource "helm_release" "argocd" {
  name       = "argocd"
  repository = "https://argoproj.github.io/argo-helm"
  chart      = "argo-cd"
  version    = var.argocd_chart_version

  namespace        = "argocd"
  create_namespace = true

  wait    = true
  timeout = 600

  atomic = true

  values = [
    yamlencode({
      # Override Argo CD container image version
      global = {
        image = {
          tag = "v3.5.9"
        }
      }
      server = {
        replicas = 1

        service = {
          type = "ClusterIP"
        }
      }

      controller = {
        replicas = 1
      }

      repoServer = {
        replicas = 1
      }

      applicationSet = {
        replicas = 1
      }
    })
  ]
}
