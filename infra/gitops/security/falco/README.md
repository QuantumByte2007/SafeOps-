<!-- Story CYBER-633 - owner: Hiba -->
# security/falco

Runtime threat detection in the EKS cluster: Falco watches the system calls of every node and Falcosidekick
sends the important events to Discord. Deployed by Argo CD (automated sync, prune, selfHeal).

Jira: CYBER-633 (Falco part; the Wazuh part lives in `infra/terraform/modules/wazuh` and `infra/gitops/security/wazuh-agent`)

Status: written and validated locally, not deployed (no cluster yet).

## What is deployed (namespace `falco`)

| Component | Source | Role |
|---|---|---|
| Falco 0.45.2 (DaemonSet, one pod per node) | chart `falcosecurity/falco` **9.2.2** (latest stable on 2026-12-11) | syscall detection with the `modern_ebpf` driver, default rules + Tiko rules |
| Falcosidekick 2.35.1 (Deployment, 2 replicas) | sub-chart of the Falco chart | forwards events to Discord, exposes Prometheus metrics |
| `falcosidekick-discord` Secret | `ExternalSecret` (AWS Secrets Manager) | `DISCORD_WEBHOOKURL`, never in Git |
| 2 ServiceMonitors, 1 PrometheusRule (4 alerts) | `manifests/config` | Falco and Falcosidekick metrics in the existing Prometheus / Grafana |

## Data flow

```text
node kernel ─ eBPF (modern_ebpf) ─► Falco (DaemonSet)
                                      │  rules: default falco-rules (falcoctl, major 5) + values/falco-tiko-rules.yaml
                                      │  priority >= notice, JSON
                                      ▼
                         http://falco-falcosidekick:2801 ─► Falcosidekick ─ priority >= warning ─► Discord webhook
Prometheus (kube-prometheus-stack, namespace observability)
   ├─ scrape falco-metrics:8765/metrics           (ServiceMonitor "falco": events, drops, CPU/memory per node)
   └─ scrape falco-falcosidekick:2801/metrics     (ServiceMonitor "falcosidekick": events per priority, output errors)
   └─ PrometheusRule "falco" ─► Alertmanager (receiver "null" until CYBER-632 adds real receivers)
```

## Layout

| Path | Content |
|---|---|
| `argocd/falco-secrets.yaml` | Application for `manifests/secrets` (wave 1) |
| `argocd/falco.yaml` | Application for the Helm chart, values from this repo (wave 2) |
| `argocd/falco-config.yaml` | Application for `manifests/config` (wave 2) |
| `values/falco-values.yaml` | driver, metrics, Falcosidekick, Discord |
| `values/falco-tiko-rules.yaml` | the 5 Tiko rules (chart `customRules`, rendered into the ConfigMap `falco-rules`) |
| `manifests/secrets/` | `ExternalSecret` for the Discord webhook |
| `manifests/config/` | ServiceMonitors and PrometheusRule |

Sync order (effective under an app-of-apps, same convention as `infra/gitops/observability`):
`observability-secrets` (-1) → `kube-prometheus-stack` (0, CRDs) → `falco-secrets` (1) → `falco`, `falco-config` (2).
Every Application creates the namespace with Pod Security `enforce: privileged` and `warn/audit: baseline`.

## Key choices

- **Driver `modern_ebpf`**: CO-RE probe built into Falco, nothing compiled or downloaded on the node. Needs a kernel
  >= 5.8 with BTF; every current EKS AMI has it (Amazon Linux 2023 6.1+, Bottlerocket, Amazon Linux 2 5.10).
  **Fallback** if a node kernel is too old or has no BTF: `driver.kind: kmod`. The init container then downloads a
  prebuilt kernel module for that exact kernel from `download.falco.org` (or builds it with the kernel headers):
  it needs egress and is more fragile on kernel upgrades. The legacy `ebpf` probe is no longer offered by the chart.
- **Default rules** come from the `falcoctl` init container (OCI artifact `falco-rules:5`). The `follow` sidecar,
  which would update the rules by itself every week, is **disabled**: rule changes go through Git (bump the chart).
- **Discord**: only `warning` and above (`falcosidekick.config.discord.minimumpriority`). The webhook is read from the
  `falcosidekick-discord` Secret (`config.existingSecret`); the chart's own `webhookurl` stays empty.
- **No Falcosidekick UI**: it would need Redis and an exposed endpoint. Events are in Discord and metrics in Grafana.
- ServiceMonitors are written in `manifests/config` (not by the chart) to follow the CYBER-632 layout. kube-prometheus-stack
  here selects every ServiceMonitor / PrometheusRule (`*SelectorNilUsesHelmValues: false`), so no special label is needed.

## Tiko rules (`values/falco-tiko-rules.yaml`, namespace `tiko` only)

| Rule | Priority | Why it is low-noise |
|---|---|---|
| Tiko shell spawned in container | WARNING | services are JVMs / nginx, probes are HTTP: no shell at run time |
| Tiko unexpected outbound connection | WARNING | private ranges (pods, RDS, RabbitMQ, VPC endpoints) and an allow list of public APIs (Stripe, SES) are excluded |
| Tiko write below etc or binary dir | ERROR | images are immutable; entrypoint scripts at start are excluded |
| Tiko service account token read | WARNING | the services never call the Kubernetes API |
| Tiko package manager in running container | ERROR | packages are installed at build time in CI |

Entrypoint scripts are recognised by name (`docker-entrypoint.sh`, `kc.sh`) and PID 1. The default macro
`container_entrypoint` is deliberately not used: it is also true for every `kubectl exec`.

## How to test later (once deployed)

```sh
kubectl -n falco get pods -o wide                       # one falco-xxxxx per node, all Running
kubectl -n falco logs ds/falco -c falco | grep -i "modern BPF"   # driver loaded
kubectl -n tiko exec -it deploy/user-service -- sh -c 'id'       # expected: Discord message
#   "Shell spawned in a Tiko container ... pod=user-service-... " (priority Warning)
kubectl -n tiko exec deploy/user-service -- cat /var/run/secrets/kubernetes.io/serviceaccount/token
#   expected: "Service account token read in a Tiko container" (Warning)
kubectl -n falco port-forward svc/falco-metrics 8765:8765 && curl -s localhost:8765/metrics | head   # metrics
```

In Prometheus (`kubectl -n observability port-forward svc/kps-prometheus 9090:9090`): targets `falco` and
`falcosidekick` are UP, and `falcosecurity_falcosidekick_outputs_total{destination="discord",status="ok"}` grows.

## Known limits

- Not tested on EKS. The rules were tested on Docker Desktop (WSL2 kernel) with the namespace condition
  replaced by a container name; `k8s.ns.name` itself (filled from the CRI pod labels) was not observed.
- The outbound allow list uses `fd.sip.name`, which depends on Falco resolving those names: an IP change of
  Stripe between two resolutions can give a false positive. Complete the list (SES region) with the real endpoints.
- If a Tiko image starts with a differently named entrypoint script that writes to `/etc`, add its name to the
  `tiko_container_startup` macro.
- Falcosidekick's Helm test pod (`helm.sh/hook: test-success`) is rendered by the chart; Argo CD does not run
  Helm tests (assumed, to check on the first sync).
- Alertmanager has no real receiver yet (CYBER-632): the 4 pipeline alerts are visible in Prometheus only.
- Falco itself is a privileged pod on every node: protect the `falco` namespace (RBAC, Argo CD project).

## What the platform side must allow (Aya: Kyverno, namespaces)

The `falco` namespace needs exceptions to the Kyverno / Pod Security policies:

| Need | Why |
|---|---|
| Pod Security `privileged` on namespace `falco` | eBPF probe, host PID |
| `privileged: true` container (or capabilities `CAP_BPF`, `CAP_PERFMON`, `CAP_SYS_RESOURCE`, `CAP_SYS_PTRACE` if `leastPrivileged` is turned on later) | loading the eBPF program |
| `hostPID: true` and hostPath mounts (`/proc`, `/sys/kernel`, `/etc`, `/dev`, container runtime socket `/run/containerd/containerd.sock`) | process tree, kernel tracing, container metadata |
| Images from `docker.io/falcosecurity/*` (falco, falcoctl, falcosidekick) | if Kyverno only accepts signed images, add the Falco signing key or an exception |
| Egress from `falco` to the falcoctl registry (`ghcr.io`, `falcosecurity.github.io`) at start, and from Falcosidekick to `discord.com:443` | default rules download and alert delivery |
