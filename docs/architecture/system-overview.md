# System Overview

## Design goals

- Keep the cashier lane responsive under intermittent connectivity.
- Isolate payment-provider logic behind a replaceable orchestration service.
- Keep OLTP transactions in relational storage with clear service ownership.
- Preserve an auditable trail for payments, refunds, settlement, and device actions.
- Allow local hardware access without exposing printers, scanners, or terminals directly to the browser runtime.

## Service boundaries

### `auth`

- Owns tenants, users, refresh tokens, OAuth clients, and JWT issuance.
- Publishes tenant and user lifecycle events through an outbox pattern.

### `catalog`

- Owns stores, tax rates, products, price records, stock positions, reservations, and movement logs.
- Exposes product lookup and availability endpoints for UI and order orchestration.

### `orders`

- Owns order drafts, lines, totals, order status transitions, and payment status tracking.
- Tracks payment authorization, capture, refund, and cancellation state independently from PSP provider details.

### `payments`

- Owns token references, payment aggregates, refunds, voids, webhook verification, provider adapters, and payment audit records.
- Translates provider-specific states into stable internal lifecycle records.

### `psp-simulator`

- Emulates provider operations with deterministic local responses.
- Enables local authorize, capture, refund, void, and chargeback testing without calling a live PSP.

### `reconciliation`

- Owns settlement batches, imported provider lines, discrepancies, and reporting summaries.
- Supports end-of-day close and comparison between expected transaction state and provider settlements.

### `notifications`

- Owns webhook subscriptions, encrypted signing secrets, delivery attempts, and retry workflows.
- Consumes domain events and fans them out to external subscribers.

### `edge-connector`

- Owns paired browser clients, short-lived sessions, command audit, and device discovery state.
- Bridges the browser UI to local hardware over secure local WebSocket JSON-RPC.

### `api-gateway`

- Provides the externally reachable REST surface.
- Centralizes upstream routing, auth enforcement, and request-level audit metadata.

## Data ownership

- Each core service owns its own Postgres schema and migration history.
- Service-local audit and outbox tables are append-only.
- Redis is reserved for cache and short-lived session acceleration.
- RabbitMQ provides the event transport backbone for eventual consistency and downstream fan-out.

## Checkout sequence

```mermaid
sequenceDiagram
  participant UI as POS UI
  participant GW as API Gateway
  participant ORD as Orders
  participant PAY as Payments
  participant PSP as PSP Simulator or Stripe

  UI->>GW: POST /api/v1/orders
  GW->>ORD: Create draft order
  UI->>GW: PUT /api/v1/orders/{id}/lines
  GW->>ORD: Replace lines and recalculate totals
  UI->>GW: POST /api/v1/orders/{id}/submit
  GW->>ORD: Move order to submitted
  UI->>GW: POST /api/v1/payment-tokens
  GW->>PAY: Register provider token reference
  UI->>GW: POST /api/v1/payments/authorizations
  GW->>PAY: Authorize payment
  PAY->>PSP: Provider authorize
  PSP-->>PAY: Provider payment id and state
  UI->>GW: POST /api/v1/orders/{id}/payments/authorize
  GW->>ORD: Record order payment authorization
  UI->>GW: POST /api/v1/payments/{paymentId}/capture
  GW->>PAY: Capture authorization
  PAY->>PSP: Provider capture
  PSP-->>PAY: Capture confirmed
  UI->>GW: POST /api/v1/orders/{id}/payments/capture
  GW->>ORD: Mark order completed
```

## Offline lane behavior

- The UI maintains a local product catalog cache and receipt history in IndexedDB.
- If network calls fail with recoverable errors, the UI persists queued sync actions locally.
- When connectivity returns, the sync worker retries catalog refreshes and sale completion in order.
- Receipt preview and browser printing remain available even when the edge connector is unavailable.

## Observability model

- Each service exposes `/metrics`, `/health/live`, and `/health/ready`.
- Compose and Kubernetes deploy Prometheus, Grafana, OTel collector, and Jaeger.
- Dashboard focus areas:
  - transactions per second
  - payment failure rate
  - p95 HTTP latency
  - queue backlog

## Scaling model

- Services are stateless and horizontally scalable.
- Postgres remains the transactional source of truth, with a plan to partition high-volume tables such as orders, payments, audit logs, and stock movements by business date or tenant key.
- Replica counts are set through Kubernetes overlays and can be raised independently for the gateway, orders, and payments hot paths.
