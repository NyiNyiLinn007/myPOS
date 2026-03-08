import { describe, expect, it } from 'vitest';

import { AuditChecksumService } from '../../src/infra/audit-checksum-service';

describe('AuditChecksumService', () => {
  it('produces deterministic checksums for equivalent payloads', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-08T00:00:00.000Z');

    const first = service.compute(
      {
        action: 'payment.authorized',
        actorId: 'user-1',
        actorType: 'user',
        aggregateId: 'payment-1',
        aggregateType: 'payment',
        ipAddress: null,
        payload: {
          b: 2,
          a: 1
        },
        tenantId: 'tenant-1',
        userAgent: null
      },
      null,
      occurredAt
    );

    const second = service.compute(
      {
        action: 'payment.authorized',
        actorId: 'user-1',
        actorType: 'user',
        aggregateId: 'payment-1',
        aggregateType: 'payment',
        ipAddress: null,
        payload: {
          a: 1,
          b: 2
        },
        tenantId: 'tenant-1',
        userAgent: null
      },
      null,
      occurredAt
    );

    expect(first).toBe(second);
  });

  it('changes the checksum when the chain predecessor changes', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-08T00:00:00.000Z');

    expect(
      service.compute(
        {
          action: 'payment.authorized',
          actorId: 'user-1',
          actorType: 'user',
          aggregateId: 'payment-1',
          aggregateType: 'payment',
          ipAddress: null,
          payload: {},
          tenantId: 'tenant-1',
          userAgent: null
        },
        'abc',
        occurredAt
      )
    ).not.toBe(
      service.compute(
        {
          action: 'payment.authorized',
          actorId: 'user-1',
          actorType: 'user',
          aggregateId: 'payment-1',
          aggregateType: 'payment',
          ipAddress: null,
          payload: {},
          tenantId: 'tenant-1',
          userAgent: null
        },
        'def',
        occurredAt
      )
    );
  });
});
