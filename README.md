# Tiko

Tiko is a multi-organization queue and appointment platform. An organization (a clinic, an
agency, a counter) signs up, pays, and runs its sites, team and queues. Every business call goes
through the api-gateway; no service trusts an `X-Auth-*` header that the gateway did not sign.

```text
                         ┌──────────────── edge network ─────────────────┐
browser ──► frontend :3000 ──/api──► api-gateway :8888                   │
   │                                    │  verifies the token, asks the   │
   │                                    │  platform for the membership,   │
   │                                    │  signs the caller context       │
   │                                    ├── platform-service :8085 ──────┐│
   │                                    ├── queue-service :8081 ─────────┤│
   │                                    └── appointment-service :8082 ───┘│
   └──────────────► Keycloak :8080 ◄──────────────────────────────────────┘
                                         backend network
                                                │
                                        PostgreSQL :5432
                                 ┌──────────────┼───────────────┐
                              platform        queue         appointments
```

- **Keycloak** (one realm `tiko`, self-registration off) only says who the user is. Accounts are
  created by platform-service (signup, staff invitations).
- **platform-service** owns organizations, sites and memberships (role + explicit sites per
  user and organization), the plan table, signup and e-mail verification.
- **api-gateway** strips every incoming `X-Auth-*` header, verifies the bearer token, resolves the
  caller's organization, role and sites from platform-service, and forwards them signed
  (HMAC-SHA256 over the context, method, path and time; 30 s validity).
- **Isolation is central**: every service verifies the signature (shared `backend/tiko-context`
  library) and sets the caller's organization, role and sites on each database connection;
  PostgreSQL row-level security (FORCE, non-superuser roles) filters every query. No query
  carries its own organization check. An endpoint-discovery test per service attacks every
  endpoint across organizations and sites, and fails the build when an endpoint has no case.

## Run locally (one command)

Windows (PowerShell):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

Linux, macOS, Git Bash:

```sh
scripts/start.sh
```

The script creates `.env` from `.env.example` (or completes it): missing keys are added and
`replace-with-...` placeholders get random secrets; a value you set is never changed and no
secret is printed. Then it runs `docker compose up -d --build --wait`. Add `-Fresh` / `--fresh`
to delete this stack's containers and data volumes first.

The system starts **empty**: no organization, no user, no ticket. Open
http://localhost:3000/signup to create the first organization and its administrator. The
Keycloak console is at http://localhost:8080/admin (`KC_ADMIN` / `KC_ADMIN_PASSWORD` from `.env`).

Ports are set in `.env` (`FRONTEND_PORT`, `GATEWAY_PORT`, `KEYCLOAK_PORT`), or for one run in the
shell, which wins over `.env`. Only those three are published, on loopback; PostgreSQL and the
services stay on the backend network (`docker-compose.debug.yml` publishes them for debugging).

Smoke test of the running stack (empty start, forged headers refused through the gateway and
straight at each service, signup through the gateway):

```sh
bash scripts/smoke.sh            # on a fresh stack
bash scripts/smoke.sh --not-fresh
```

### Simulated for now

- **E-mail**: messages are stored in the platform's `email_outbox`; the signup screen shows its own
  messages (`platform.email.simulated`, on by default). A real sender replaces `OutboxEmailSender`
  behind the `EmailSender` interface.
- **Payment**: no payment provider is connected. `POST /api/platform/signup/{id}/simulated-payment`
  activates the organization (`platform.payments.simulated`, 404 when off).
- **Customer pages** (QR code, ticket, booking) and the **platform console** still run on the
  in-memory prototype store in the browser and are labelled PROTOTYPE (step 2B).

## API (through the gateway)

| Method | Path | Who |
|---|---|---|
| GET | `/api/platform/plans` | public |
| POST | `/api/platform/signup` | public: organization (PENDING_PAYMENT) + first ORG_ADMIN |
| POST | `/api/platform/signup/verify` | public, one-time e-mail token |
| GET | `/api/platform/signup/{id}`, `/{id}/emails` | the unfinished signup (`X-Signup-Token`) |
| POST | `/api/platform/signup/{id}/simulated-payment` | the unfinished signup (`X-Signup-Token`) |
| GET | `/api/platform/me` | any member |
| GET | `/api/platform/sites` | any member (their own sites) |
| POST / PUT | `/api/platform/sites`, `/sites/{id}` | ORG_ADMIN (plan site limit, branding module) |
| GET | `/api/platform/staff` | MANAGER (own sites), ORG_ADMIN |
| POST | `/api/platform/staff` | ORG_ADMIN: invitation with a temporary password |
| PUT | `/api/platform/staff/{id}/active` | ORG_ADMIN (one active ORG_ADMIN always kept) |
| GET / POST | `/api/queues?siteId=`, `/api/queues` | members of the site / MANAGER, ORG_ADMIN |
| PUT / DELETE | `/api/queues/{id}` | MANAGER, ORG_ADMIN |
| GET | `/api/queues/{id}/counter` | members of the site |
| POST / PUT | `/api/queues/{id}/call-next`, `/api/queues/{id}/status` | members of the site |
| POST | `/api/tickets/{id}/served`, `/api/tickets/{id}/no-show` | members of the site |
| GET / PUT | `/api/site-hours/{siteId}` | members of the site / MANAGER, ORG_ADMIN |
| GET | `/api/appointments?siteId=` | members of the site |
| POST | `/api/appointments/{id}/complete`, `/{id}/no-show` | members of the site |

Errors are `{"code": "...", "status": n}` with a stable code (`PLAN_LIMIT`, `MODULE_LOCKED`,
`LAST_ADMIN`, `EMAIL_TAKEN`, `ORG_NOT_ACTIVE`, ...). Schemas are owned by Flyway; migrations are
never edited once released.

## Keycloak setup

`keycloak/bootstrap.sh` runs in the one-shot `keycloak-init` container after Keycloak is healthy.
It converges the `tiko` realm (self-registration off, no role, no group, no user), the clients
`frontend` (public, PKCE S256), `tiko-backend` (the gateway) and `tiko-platform` (platform-service,
`view-users` + `manage-users` only), and the `tiko-api` audience. It writes each generated client
secret to the volume of the service that owns it. It is safe to rerun:

```sh
docker compose run --rm keycloak-init
```

## Frontend development server

With the stack running, start Vite from the frontend directory:

```sh
cd frontend
npm run dev
```

Open http://localhost:5173. Vite proxies `/api` requests to the gateway on port 8888.
