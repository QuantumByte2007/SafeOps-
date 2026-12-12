# No AWS access: the providers and the platform state are mocked. Run with `terraform test`.

mock_provider "aws" {
  mock_data "aws_caller_identity" { defaults = { account_id = "111122223333" } }
  mock_data "aws_eks_cluster" {
    defaults = { endpoint = "https://cluster.invalid", certificate_authority = [{ data = "dGVzdA==" }] }
  }
}

mock_provider "helm" {}

override_data {
  target = data.terraform_remote_state.platform
  values = { outputs = { cluster_name = "tiko" } }
}

run "argocd_is_not_public" {
  command = plan
  assert {
    condition     = yamldecode(helm_release.argocd.values[0]).server.service.type == "ClusterIP" && !can(yamldecode(helm_release.argocd.values[0]).server.ingress)
    error_message = "Argo CD is only reached with kubectl port-forward (CYBER-631)"
  }
  assert {
    condition     = can(regex("^[0-9]+\\.[0-9]+\\.[0-9]+$", helm_release.argocd.version))
    error_message = "the chart version must be pinned"
  }
}
