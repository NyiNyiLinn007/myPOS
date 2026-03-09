import { describe, expect, it } from 'vitest';

import type { CommandAuditInput } from '../../app/domain/models';
import { AuditChecksumService } from '../../app/infra/audit-checksum-service';

const baseInput: CommandAuditInput = {
  clientId: 'client-1',
  commandName: 'receipt.print',
  deviceId: 'printer-main',
  deviceType: 'printer',
  errorCode: null,
  requestPayload: {
    lines: [
      {
        type: 'text',
        value: 'Total: 12.00'
      }
    ]
  },
  responsePayload: {
    bytesWritten: 123
  },
  sessionId: 'session-1',
  status: 'success'
};

describe('AuditChecksumService', () => {
  it('produces the same checksum for equivalent payloads', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T12:00:00.000Z');

    const left = service.compute(baseInput, null, occurredAt);
    const right = service.compute(
      {
        ...baseInput,
        requestPayload: {
          lines: [
            {
              value: 'Total: 12.00',
              type: 'text'
            }
          ]
        }
      },
      null,
      occurredAt
    );

    expect(left).toBe(right);
  });

  it('changes the checksum when the previous hash changes', () => {
    const service = new AuditChecksumService();
    const occurredAt = new Date('2026-03-09T12:00:00.000Z');

    expect(service.compute(baseInput, 'previous-1', occurredAt)).not.toBe(
      service.compute(baseInput, 'previous-2', occurredAt)
    );
  });
});
