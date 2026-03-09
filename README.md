# enterprise-pos

Enterprise POS is a production-oriented POS platform scaffold built as a TypeScript monorepo. It includes stateless Fastify microservices, a React offline-first cashier UI, a local edge connector for device access, a PSP simulator for local development, and deployable Docker Compose and Kubernetes artifacts.

## What is included

- `services/auth`: OAuth2 and OIDC flows, JWT issuance, RBAC, tenant bootstrap, and user lifecycle.
- `services/catalog`: stores, tax rates, products, price lookup, stock movements, and reservations.
- `services/orders`: draft orders, line recalculation, submit, cancel, authorize, capture, and refund tracking.
- `services/payments`: token registration, Stripe and simulator adapters, capture, refund, void, and webhook intake.
- `services/psp-simulator`: deterministic authorize, capture, refund, void, and chargeback webhook simulation.
- `services/reconciliation`: batch close, settlement import, discrepancy resolution, and reporting summaries.
- `services/notifications`: webhook subscriptions, signed delivery, retry, and event fan-out.
- `services/edge-connector`: local pairing, short-lived sessions, device enumeration, audited commands, and WebSocket JSON-RPC.
- `services/api-gateway`: versioned ingress, principal forwarding, upstream routing, and gateway admin metadata.
- `web/pos-ui`: cashier SPA with IndexedDB caching, sync queueing, keyboard shortcuts, and receipt preview.
- `infra/`: local compose stack, Prometheus, Grafana, OTel collector, Jaeger, Kubernetes base manifests, and deployment overlays.

## Architecture

```mermaid
flowchart LR
  UI["POS UI (React + IndexedDB)"] --> GW["API Gateway"]
  UI --> EDGE["Edge Connector"]
  EDGE --> DEV["Printer / Scanner / Drawer / Scale / Terminal"]

  GW --> AUTH["Auth"]
  GW --> CAT["Catalog"]
  GW --> ORD["Orders"]
  GW --> PAY["Payments"]
  GW --> REC["Reconciliation"]
  GW --> NOTIF["Notifications"]

  ORD -. domain events .-> BUS["RabbitMQ / Event Bus"]
  PAY -. domain events .-> BUS
  CAT -. domain events .-> BUS
  BUS --> NOTIF
  BUS --> REC

  PAY --> STRIPE["Stripe Adapter"]
  PAY --> PSP["PSP Simulator"]

  AUTH --> PG["Postgres (per-service DBs)"]
  CAT --> PG
  ORD --> PG
  PAY --> PG
  REC --> PG
  NOTIF --> PG
  EDGE --> PG
  GW --> PG

  UI -. metrics/logs/traces .-> OBS["Prometheus / Grafana / OTel / Jaeger"]
  GW -. metrics/logs/traces .-> OBS
```

Additional architecture notes live in [system-overview.md](/D:/Test%20Services/EzPos/enterprise-pos/docs/architecture/system-overview.md).

## Security and compliance posture

- Raw PANs are never persisted. The payments boundary stores provider token references only.
- Payment and refund operations append immutable audit log entries.
- JWT-based service and user auth is implemented in `auth`; local development can use explicit dev headers where enabled.
- Secrets are injected through environment variables and are intended to be backed by KMS or secret stores in deployed environments.
- Edge hardware access stays local to the workstation through the edge connector and short-lived WebSocket sessions.

## Quick start

### Prerequisites

- Node.js 20.11+ and npm 10+
- Docker Desktop or compatible Docker Engine
- Kubernetes tooling for manifest validation or deployment: `kubectl`, ingress controller, and optionally `kustomize`

### Install

```bash
npm ci
```

### Run locally with the simulator stack

1. Copy [infra/compose/.env.example](/D:/Test%20Services/EzPos/enterprise-pos/infra/compose/.env.example) to `infra/compose/.env` and set non-default development secrets.
2. Start the full stack:

```bash
docker compose -f infra/compose/docker-compose.yml up --build
```

3. Open:

- Cashier UI: `http://localhost:4173`
- API gateway: `http://localhost:4000`
- Prometheus: `http://localhost:9090`
- Grafana: `http://localhost:3001`
- Jaeger: `http://localhost:16686`

The compose stack creates per-service databases, applies the service-owned SQL migrations, and wires the UI to the gateway plus the local PSP simulator.

## Local development model

- The UI defaults to the PSP simulator and dev-header auth so checkout can be exercised without an IdP bootstrap.
- Auth bootstrap and OAuth token flows are still available through the auth service for bearer-token testing.
- Integration tests rely on container-backed Postgres instances; unit tests run directly from the workspace.

## Quality gates

```bash
npm run build
npm run test:unit
npm run test:integration
npm run test:e2e -w @enterprise-pos/pos-ui
```

CI/CD workflow definitions are in [ci.yml](/D:/Test%20Services/EzPos/enterprise-pos/.github/workflows/ci.yml), [cd-canary.yml](/D:/Test%20Services/EzPos/enterprise-pos/.github/workflows/cd-canary.yml), and [security.yml](/D:/Test%20Services/EzPos/enterprise-pos/.github/workflows/security.yml).

## Deployment

- Local development uses Docker Compose from [docker-compose.yml](/D:/Test%20Services/EzPos/enterprise-pos/infra/compose/docker-compose.yml).
- Kubernetes base manifests live under [infra/k8s/base](/D:/Test%20Services/EzPos/enterprise-pos/infra/k8s/base).
- Environment overlays are in [infra/k8s/overlays/local](/D:/Test%20Services/EzPos/enterprise-pos/infra/k8s/overlays/local), [infra/k8s/overlays/staging](/D:/Test%20Services/EzPos/enterprise-pos/infra/k8s/overlays/staging), and [infra/k8s/overlays/prod](/D:/Test%20Services/EzPos/enterprise-pos/infra/k8s/overlays/prod).

The deployment strategy is blue/green or canary-friendly at the workflow level and uses rolling deployments plus overlay-specific replica counts at the manifest level.

## API and integration docs

- cURL walkthroughs: [curl-examples.md](/D:/Test%20Services/EzPos/enterprise-pos/docs/api/curl-examples.md)
- ADRs: [docs/adr](/D:/Test%20Services/EzPos/enterprise-pos/docs/adr)
- Runbook: [incident-response.md](/D:/Test%20Services/EzPos/enterprise-pos/docs/runbooks/incident-response.md)
- Postman collection: [enterprise-pos.postman_collection.json](/D:/Test%20Services/EzPos/enterprise-pos/openapi/postman/enterprise-pos.postman_collection.json)
- Postman environment: [enterprise-pos.local.postman_environment.json](/D:/Test%20Services/EzPos/enterprise-pos/openapi/postman/enterprise-pos.local.postman_environment.json)

## Notes

- Redis and RabbitMQ are provisioned in the local and Kubernetes scaffolds even where the current service implementations are still using direct request/response paths. They are part of the deployment contract for the event-driven and cache/session architecture.
- OpenAPI is currently published as service-local fragments in each service’s `openapi/` folder. The documentation set points to those fragments until a bundled gateway spec and generated SDK jobs are added.
