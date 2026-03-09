# ADR 0004: Use Per-Service Postgres Databases with Partition-Friendly Schemas

## Status

Accepted

## Context

The platform needs OLTP correctness, append-only auditability, and room to scale to higher transaction volumes without forcing every service into a shared relational schema.

## Decision

- Keep each service on its own logical Postgres database.
- Let each service own its own migration scripts and schema evolution.
- Model high-churn tables such as orders, payments, stock movements, reconciliation imports, and audit logs so they can be partitioned by business date or tenant key later.
- Use outbox tables in the owning database to preserve write-plus-publish durability.

## Consequences

### Positive

- Service ownership stays clear and migrations are isolated.
- Future partitioning or archival can be tuned per domain instead of globally.
- Local compose bootstrapping remains simple while still matching production service boundaries.

### Negative

- Cross-service joins are intentionally unavailable.
- Reporting and reconciliation need read-model or import workflows instead of querying across domains directly.

## Notes

The scaffold currently provisions all service databases in one Postgres instance for local development. Production can replace that with managed Postgres instances, replicas, and partitioning policies without changing service contracts.
