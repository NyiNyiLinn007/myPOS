import { describe, expect, it } from 'vitest';

import type { GatewayAuditInput } from '../../src/domain/models';
import { AuditChecksumService } from '../../src/infra/audit-checksum-service';

const baseAuditInput: GatewayAuditInput = {
  durationMs: 25,
  method: 'POST',
  principalSub: 'user-1',
  requestId: 'request-1',
  responseHeaders: {
    'content-type': 'application/json',
    'x-request-id': 'request-1'
  },
  routePath: '/api/v1/orders',
  statusCode: 201,
  tenantId: '11111111-1111-1111-1111-111111111111',
  upstreamService: 'orders',
  upstreamUrl: 'http://orders:4003/api/v1/orders'
};

describe('AuditChecksumService', () => {
  it('produces stable checksums for equivalent header ordering', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T12:00:00.000Z');

    const first = service.compute(baseAuditInput, 'previous', occurredAt);
    const second = service.compute(
      {
        ...baseAuditInput,
        responseHeaders: {
          'x-request-id': 'request-1',
          'content-type': 'application/json'
        }
      },
      'previous',
      occurredAt
    );

    expect(first).toBe(second);
  });

  it('changes the checksum when the previous chain checksum changes', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T12:00:00.000Z');

    expect(service.compute(baseAuditInput, 'chain-a', occurredAt)).not.toBe(
      service.compute(baseAuditInput, 'chain-b', occurredAt)
    );
  });

  it('changes the checksum when the payload changes', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T12:00:00.000Z');

    expect(service.compute(baseAuditInput, null, occurredAt)).not.toBe(
      service.compute(
        {
          ...baseAuditInput,
          statusCode: 500
        },
        null,
        occurredAt
      )
    );
  });
});
