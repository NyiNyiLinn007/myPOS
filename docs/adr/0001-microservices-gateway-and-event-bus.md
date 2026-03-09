# ADR 0001: Use Microservices Behind a Versioned API Gateway and Event Bus

## Status

Accepted

## Context

The platform must support payment orchestration, catalog and inventory operations, order state transitions, reconciliation, hardware access, and tenant-aware auth. These concerns scale differently, have different compliance boundaries, and benefit from independent deployability.

## Decision

- Split the system into service-specific deployables for auth, catalog, orders, payments, reconciliation, notifications, edge-connector, PSP simulator, and API gateway.
- Expose external traffic through a versioned gateway under `/api/v1`.
- Use RabbitMQ-compatible event transport for eventual consistency and downstream fan-out.
- Persist service-originating events through an outbox table in the owning service database before publication.

## Consequences

### Positive

- Payment-provider logic stays isolated from order and catalog domains.
- Reconciliation and notification workloads can evolve independently from the checkout hot path.
- Service-level scaling and rollout policies are possible in Kubernetes overlays and CI/CD workflows.

### Negative

- Operational overhead increases versus a single deployable.
- End-to-end workflows depend on correlation across services and event delivery.
- Contract drift becomes a real risk unless OpenAPI fragments and integration tests are kept current.

## Notes

The current scaffold still contains a mix of synchronous request flows and event-ready infrastructure. The event bus, outbox tables, and notifications/reconciliation consumers are part of the target architecture contract even where a direct call path is still used in local flows.
