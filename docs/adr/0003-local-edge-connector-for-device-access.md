# ADR 0003: Use a Local Edge Connector for Hardware Integration

## Status

Accepted

## Context

Browsers should not talk directly to receipt printers, scanners, drawers, scales, or local terminal drivers using ad hoc device APIs. The platform needs a secure local abstraction with auditable command history and compatibility with non-browser driver stacks.

## Decision

- Run a local edge connector as a workstation-side service.
- Pair browser clients using a local pairing code and issue short-lived session tokens.
- Expose hardware commands through WebSocket JSON-RPC rather than direct browser-to-driver integration.
- Keep a native-helper escape hatch for platform-specific drivers where Node-only access is not enough.

## Consequences

### Positive

- Hardware access remains local and replaceable.
- Device commands can be audited independently from browser activity.
- CI can exercise workflows through mock drivers without requiring real hardware.

### Negative

- A local service must be deployed, updated, and supported on the POS workstation.
- Browser UX depends on pairing and session issuance instead of direct device APIs.

## Notes

The current scaffold includes pairing, session issuance, device inventory, command audit, ESC/POS encoding, and mock printer/scanner/drawer/scale/terminal drivers.
