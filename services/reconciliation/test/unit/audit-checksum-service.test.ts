import { describe, expect, it } from 'vitest';

import { AuditChecksumService } from '../../src/infra/audit-checksum-service';

describe('AuditChecksumService', () => {
  it('produces deterministic checksums', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T00:00:00.000Z');

    const first = service.compute(
      {
        action: 'reconciliation.batch.closed',
        actorId: 'store-manager',
        actorType: 'user',
        aggregateId: 'batch-1',
        aggregateType: 'reconciliation_batch',
        ipAddress: null,
        payload: { b: 2, a: 1 },
        tenantId: 'tenant-1',
        userAgent: null
      },
      null,
      occurredAt
    );

    const second = service.compute(
      {
        action: 'reconciliation.batch.closed',
        actorId: 'store-manager',
        actorType: 'user',
        aggregateId: 'batch-1',
        aggregateType: 'reconciliation_batch',
        ipAddress: null,
        payload: { a: 1, b: 2 },
        tenantId: 'tenant-1',
        userAgent: null
      },
      null,
      occurredAt
    );

    expect(first).toBe(second);
  });

  it('handles nested arrays deterministically', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T00:00:00.000Z');

    const checksum = service.compute(
      {
        action: 'reconciliation.batch.matched',
        actorId: 'service',
        actorType: 'service',
        aggregateId: 'batch-2',
        aggregateType: 'reconciliation_batch',
        ipAddress: null,
        payload: {
          discrepancies: [{ type: 'missing_settlement' }, { type: 'chargeback' }],
          values: [1, 2, 3]
        },
        tenantId: 'tenant-1',
        userAgent: null
      },
      'previous',
      occurredAt
    );

    expect(checksum).toHaveLength(64);
  });
});
