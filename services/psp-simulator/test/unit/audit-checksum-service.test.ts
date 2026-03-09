import { describe, expect, it } from 'vitest';

import { AuditChecksumService } from '../../src/infra/audit-checksum-service';

describe('AuditChecksumService', () => {
  it('produces deterministic checksums', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T00:00:00.000Z');

    const first = service.compute(
      {
        action: 'psp.authorized',
        actorId: 'payments-service',
        actorType: 'service',
        aggregateId: 'payment-1',
        aggregateType: 'simulated_payment',
        ipAddress: null,
        payload: { b: 2, a: 1 },
        userAgent: null
      },
      null,
      occurredAt
    );

    const second = service.compute(
      {
        action: 'psp.authorized',
        actorId: 'payments-service',
        actorType: 'service',
        aggregateId: 'payment-1',
        aggregateType: 'simulated_payment',
        ipAddress: null,
        payload: { a: 1, b: 2 },
        userAgent: null
      },
      null,
      occurredAt
    );

    expect(first).toBe(second);
  });

  it('handles nested arrays in payloads deterministically', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T00:00:00.000Z');

    const first = service.compute(
      {
        action: 'psp.refunded',
        actorId: 'payments-service',
        actorType: 'service',
        aggregateId: 'payment-2',
        aggregateType: 'simulated_payment',
        ipAddress: null,
        payload: {
          entries: [{ amountMinor: 100 }, { amountMinor: 250 }],
          flags: ['partial', 'manual']
        },
        userAgent: null
      },
      'previous-checksum',
      occurredAt
    );

    const second = service.compute(
      {
        action: 'psp.refunded',
        actorId: 'payments-service',
        actorType: 'service',
        aggregateId: 'payment-2',
        aggregateType: 'simulated_payment',
        ipAddress: null,
        payload: {
          entries: [{ amountMinor: 100 }, { amountMinor: 250 }],
          flags: ['partial', 'manual']
        },
        userAgent: null
      },
      'previous-checksum',
      occurredAt
    );

    expect(first).toBe(second);
  });
});
