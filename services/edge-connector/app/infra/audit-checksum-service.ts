import { createHash } from 'crypto';

import type { CommandAuditInput } from '../domain/models';

const stableStringify = (value: unknown): string => {
  if (Array.isArray(value)) {
    return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;
  }

  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const entries = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`);
    return `{${entries.join(',')}}`;
  }

  return JSON.stringify(value);
};

export class AuditChecksumService {
  public compute(input: CommandAuditInput, previousChecksum: string | null, occurredAt: Date): string {
    const canonicalRecord = stableStringify({
      clientId: input.clientId,
      commandName: input.commandName,
      deviceId: input.deviceId,
      deviceType: input.deviceType,
      errorCode: input.errorCode,
      occurredAt: occurredAt.toISOString(),
      requestPayload: input.requestPayload,
      responsePayload: input.responsePayload,
      sessionId: input.sessionId,
      status: input.status
    });

    return createHash('sha256')
      .update(previousChecksum ?? 'GENESIS')
      .update('|')
      .update(canonicalRecord)
      .digest('hex');
  }
}
