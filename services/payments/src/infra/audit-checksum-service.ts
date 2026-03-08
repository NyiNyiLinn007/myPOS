import { createHash } from 'crypto';

import type { AuditLogInput } from '../domain/models';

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
  public compute(input: AuditLogInput, previousChecksum: string | null, occurredAt: Date): string {
    const canonicalRecord = stableStringify({
      action: input.action,
      actorId: input.actorId,
      actorType: input.actorType,
      aggregateId: input.aggregateId,
      aggregateType: input.aggregateType,
      occurredAt: occurredAt.toISOString(),
      payload: input.payload,
      tenantId: input.tenantId
    });

    return createHash('sha256')
      .update(previousChecksum ?? 'GENESIS')
      .update('|')
      .update(canonicalRecord)
      .digest('hex');
  }
}
