# ADR 0002: Keep Raw Card Data Out of Platform Storage

## Status

Accepted

## Context

The POS platform must follow PCI-aligned principles. Browser UI, orders, and reporting services must not become a storage boundary for raw cardholder data.

## Decision

- Do not persist raw PAN, track data, or card security codes anywhere in platform storage.
- Accept only PSP-issued or PSP-compatible token references at the payments boundary.
- Store provider token references, metadata, masked card data, and token lifecycle state in `payment_tokens`.
- Route provider-specific flows through the payments service so token registration, webhook verification, capture, refund, and void logic remain centralized.
- Record payment and refund activity in append-only audit logs.

## Consequences

### Positive

- The blast radius of payment-data handling is reduced.
- PSP implementations can be replaced behind a stable internal contract.
- Audit and reconciliation records can reference provider artifacts without copying sensitive payloads into unrelated services.

### Negative

- Real terminal and PSP integrations require careful token handoff and webhook verification logic.
- Debugging provider issues sometimes requires secure access to provider dashboards instead of local database inspection alone.

## Notes

The payments service currently includes Stripe and simulator adapters. Real deployments should source secrets from KMS-backed secret stores and rotate webhook and signing keys on a defined schedule.
