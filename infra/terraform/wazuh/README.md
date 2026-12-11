# wazuh

EC2 for the Wazuh manager and the internal NLB. Sizing and cost still to estimate.

Jira: CYBER-633

Status: module written (`infra/terraform/modules/wazuh`, Wazuh 4.14.11 all-in-one on t3.large, internal NLB,
SSM-only access), not applied. This root (backend, provider, call of the module with the network and EKS outputs)
is written once the network and platform roots exist. Agents: `infra/gitops/security/wazuh-agent`.
