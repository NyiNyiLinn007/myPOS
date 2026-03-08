import { describe, expect, it } from 'vitest';

import { AuditChecksumService } from '../../src/infra/audit-checksum-service';

describe('AuditChecksumService', () => {
  it('produces stable hashes for identical content', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-08T10:00:00Z');
    const input = {
      action: 'user.registered',
      actorId: 'user-1',
      actorType: 'user' as const,
      aggregateId: 'user-1',
      aggregateType: 'user',
      ipAddress: null,
      payload: {
        email: 'cashier@example.com',
        roles: ['cashier']
      },
      tenantId: 'tenant-1',
      userAgent: null
    };

    expect(service.compute(input, null, occurredAt)).toBe(service.compute(input, null, occurredAt));
  });

  it('changes when payload or previous checksum changes', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-08T10:00:00Z');
    const base = {
      action: 'auth.password_grant_issued',
      actorId: 'user-1',
      actorType: 'user' as const,
      aggregateId: 'user-1',
      aggregateType: 'user',
      ipAddress: null,
      payload: {
        sessionId: 'a'
      },
      tenantId: 'tenant-1',
      userAgent: null
    };

    const first = service.compute(base, 'previous-1', occurredAt);
    const second = service.compute(
      {
        ...base,
        payload: { sessionId: 'b' }
      },
      'previous-1',
      occurredAt
    );
    const third = service.compute(base, 'previous-2', occurredAt);

    expect(first).not.toBe(second);
    expect(first).not.toBe(third);
  });
});
