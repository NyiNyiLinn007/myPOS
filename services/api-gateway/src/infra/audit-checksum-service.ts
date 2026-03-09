import { createHash } from 'crypto';

import type { GatewayAuditInput } from '../domain/models';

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
  public compute(input: GatewayAuditInput, previousChecksum: string | null, occurredAt: Date): string {
    const canonicalRecord = stableStringify({
      durationMs: input.durationMs,
      method: input.method,
      occurredAt: occurredAt.toISOString(),
      principalSub: input.principalSub,
      requestId: input.requestId,
      responseHeaders: input.responseHeaders,
      routePath: input.routePath,
      statusCode: input.statusCode,
      tenantId: input.tenantId,
      upstreamService: input.upstreamService,
      upstreamUrl: input.upstreamUrl
    });

    return createHash('sha256')
      .update(previousChecksum ?? 'GENESIS')
      .update('|')
      .update(canonicalRecord)
      .digest('hex');
  }
}
