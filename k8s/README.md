# Tiko on Kubernetes (Kustomize)

These manifests mirror `docker-compose.yml` for a local Minikube or kind cluster with the NGINX
Ingress controller, a default `ReadWriteOnce` storage class and a CNI that enforces
NetworkPolicies. They are the starting point for the cloud deployment, not a finished cloud
configuration (see "Towards AWS" below).

| Workload | Kind | Port | Notes |
|---|---|---|---|
| frontend | Deployment | 8080 | nginx, forwards `/api` to the gateway |
| api-gateway | Deployment | 8888 | Keycloak token check, organization from the host name |
| organization-service | Deployment | 8085 | database `platform`, Stripe, e-mails, Keycloak realm sync |
| queue-service | Deployment | 8081 | database `tiko`, publishes to RabbitMQ |
| appointment-service | Deployment | 8082 | database `appointments`, publishes to RabbitMQ |
| ticket-service, user-service, estimation-service, onboarding-service | Deployment | 8089, 8087, 8086, 8091 | no database |
| notification-service | Deployment, **1 replica** | 8090 | live updates (SSE), reads RabbitMQ |
| postgres | StatefulSet | 5432 | databases platform, tiko, appointments, keycloak |
| rabbitmq | StatefulSet | 5672 | |
| keycloak | Deployment | 8080 | production mode (`start`), data in PostgreSQL |
| keycloak-bootstrap | Job | | realm, clients, client secrets |
| mailpit | Deployment | 1025, UI 8025 | development SMTP, relays nothing |

Every Java service exposes its health and metrics on port 9090 (`/actuator/health/*`,
`/actuator/prometheus`); the probes use it.

## Observability contract

`infra/gitops/observability` scrapes the application. These manifests keep its contract:

- every Service and pod carries `app.kubernetes.io/name: <service>`;
- the 9 Java Services have a port named `management` (9090), RabbitMQ a port named `prometheus`
  (15692);
- the network policies let the `observability` namespace scrape those ports, and let the Java
  services send traces to Alloy (4317, 4318).

Traces are off (`OTEL_SDK_DISABLED: "true"` in `configmap.yaml`, as in the images): set it to
`"false"` once Alloy runs in the cluster.

## Addresses

| Host | Serves |
|---|---|
| `tiko.local` | the portal |
| `<handle>.tiko.local` | one organization (the ingress has a `*.tiko.local` rule) |
| `auth.tiko.local` | Keycloak (`auth` is a reserved organization handle) |

Keycloak's `frontend` client accepts the portal origin (`TIKO_FRONTEND_ORIGINS`, set by the
bootstrap Job) and every live organization address: organization-service keeps those in step
by itself (KeycloakRealmSync), so there is no wildcard in Keycloak. To change the domain, edit
the addresses in `configmap.yaml` and build the frontend image with the new Keycloak address.

## Secrets

`secret.yaml` holds placeholders only. Replace every `REPLACE_WITH_*` value before applying, and
never commit the real values. `PROVIDER_CLIENT_SECRET` (gateway) and `PLATFORM_CLIENT_SECRET`
(organization-service) are chosen by you: the bootstrap Job sets these exact values on the
`tiko-backend` and `tiko-platform` clients, so the services read them from the same Secret and
nothing has to be handed over from the Job. `TIKO_CONTEXT_KEY` needs at least 32 characters.

```powershell
# a random value for each secret (PowerShell)
-join ((48..57)+(65..90)+(97..122) | Get-Random -Count 48 | % {[char]$_})
```

```sh
grep -n REPLACE_WITH_ k8s/secret.yaml   # must print nothing
```

## Minikube

1. Start a cluster with an enforcing CNI and the ingress addon:

   ```sh
   minikube start --cpus=4 --memory=8192 --cni=calico
   minikube addons enable ingress
   ```

2. Build the images from the repository root (the Java Dockerfiles build from `backend/`) and
   load them. The frontend has the Keycloak address built in:

   ```sh
   for s in organization-service queue-service appointment-service ticket-service user-service \
            estimation-service notification-service onboarding-service api-gateway; do
     docker build -f backend/$s/Dockerfile -t tiko/$s:local backend
     minikube image load tiko/$s:local
   done
   docker build --build-arg VITE_KEYCLOAK_URL=http://auth.tiko.local \
     --build-arg VITE_KEYCLOAK_REALM=tiko --build-arg VITE_KEYCLOAK_CLIENT_ID=frontend \
     -t tiko/frontend:local frontend
   minikube image load tiko/frontend:local
   ```

3. Map the hosts to `minikube ip` in your hosts file. A hosts file has no wildcard: add each
   organization address you use.

   ```
   <minikube-ip> tiko.local auth.tiko.local <handle>.tiko.local
   ```

4. Apply and wait:

   ```sh
   kubectl apply -k k8s/
   kubectl wait --for=condition=complete job/keycloak-bootstrap -n tiko --timeout=10m
   kubectl wait --for=condition=available deployment --all -n tiko --timeout=10m
   kubectl get pods,services,ingress -n tiko
   ```

5. Open http://tiko.local. Mail sent by the application is in Mailpit:
   `kubectl port-forward -n tiko service/mailpit 8025:8025`, then http://localhost:8025.

## kind

Create the cluster without the default CNI, install Calico and an NGINX Ingress controller (in
namespace `ingress-nginx`) from their kind instructions, then load the same images:

```sh
kind load docker-image --name tiko tiko/organization-service:local tiko/queue-service:local \
  tiko/appointment-service:local tiko/ticket-service:local tiko/user-service:local \
  tiko/estimation-service:local tiko/notification-service:local tiko/onboarding-service:local \
  tiko/api-gateway:local tiko/frontend:local
kubectl apply -k k8s/
```

kind's default kindnet CNI does not enforce NetworkPolicies.

## Network policies

`network-policies.yaml` denies everything in and out, then allows the calls the application
makes, as the compose networks do:

- from the ingress controller: frontend and Keycloak only;
- frontend -> api-gateway -> the services; each service accepts only its known callers;
- PostgreSQL from organization, queue, appointment and Keycloak; RabbitMQ from queue,
  appointment and notification; Mailpit from organization and Keycloak;
- out of the cluster: organization-service (Stripe on 443, SMTP on 587/465) and Keycloak (SMTP);
- the `observability` namespace: metrics in (9090, 15692), traces out (4317, 4318).

On first start the services restart a few times until PostgreSQL, RabbitMQ and Keycloak are
ready: Kubernetes has no `depends_on`, the restarts are expected.

## Re-applying

- A Job cannot be changed: `kubectl delete job keycloak-bootstrap -n tiko` before re-applying a
  changed bootstrap script or Job. The script is idempotent.
- `db-init.sh` runs only on an empty data volume. A database added later must be created by hand.
- The bootstrap Job resets the `frontend` client's origins to the portal origin; organization-service
  puts the organization addresses back within ten minutes.

## Towards AWS

- Images in ECR (`kustomize edit set image`, see `kustomization.yaml`).
- PostgreSQL in RDS: remove `postgres.yaml`, point the JDBC URLs and Keycloak's `KC_DB_URL` at
  RDS, create the four databases and users once.
- Secrets from AWS Secrets Manager through External Secrets instead of `secret.yaml`.
- Addresses: https origins, `TIKO_TENANT_SCHEME=https`, a wildcard Route 53 record and an ACM
  certificate for the domain and `*.domain`, an ALB ingress instead of NGINX.
- `PLATFORM_PAYMENTS_PROVIDER=stripe` with Stripe test keys; the WAF must pass the webhook body
  unchanged.
- Mail through Amazon SES (remove `mailpit.yaml`); the SES sandbox only delivers to verified
  addresses.
- Keep notification-service at one replica until each instance has its own RabbitMQ queue.
