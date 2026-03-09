import { describe, expect, it } from 'vitest';

import type { AuditLogInput } from '../../src/domain/models';
import { AuditChecksumService } from '../../src/infra/audit-checksum-service';

const baseInput: AuditLogInput = {
  action: 'notifications.subscription.created',
  actorId: 'user-1',
  actorType: 'user',
  aggregateId: 'subscription-1',
  aggregateType: 'notification_subscription',
  ipAddress: null,
  payload: {
    callbackUrl: 'https://example.com/webhooks',
    eventPatterns: ['orders.*'],
    nested: {
      enabled: true,
      retryCount: 3
    }
  },
  tenantId: 'tenant-1',
  userAgent: null
};

describe('AuditChecksumService', () => {
  it('produces the same checksum for semantically identical payloads', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T10:00:00.000Z');

    const left = service.compute(baseInput, null, occurredAt);
    const right = service.compute(
      {
        ...baseInput,
        payload: {
          nested: {
            retryCount: 3,
            enabled: true
          },
          eventPatterns: ['orders.*'],
          callbackUrl: 'https://example.com/webhooks'
        }
      },
      null,
      occurredAt
    );

    expect(left).toBe(right);
  });

  it('chains the previous checksum into the next record hash', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T10:00:00.000Z');

    const genesis = service.compute(baseInput, null, occurredAt);
    const chained = service.compute(baseInput, 'previous-checksum', occurredAt);

    expect(chained).not.toBe(genesis);
    expect(chained).toHaveLength(64);
  });
});
