import type { PoolClient } from 'pg';

import type { GatewayAuditInput, GatewayAuditRecord } from '../../domain/models';
import type { PgDatabase } from '../database';
import { AuditChecksumService } from '../audit-checksum-service';

import type { GatewayAuditRepository } from './contracts';

type PreviousChecksumRow = {
  checksum: string | null;
};

type GatewayAuditRow = {
  event_id: string;
  request_id: string;
  tenant_id: string | null;
  principal_sub: string | null;
  upstream_service: GatewayAuditRecord['upstreamService'];
  method: string;
  route_path: string;
  upstream_url: string;
  status_code: number;
  duration_ms: number;
  response_headers: Record<string, string>;
  occurred_at: Date;
  previous_checksum: string | null;
  checksum: string;
};

export class PostgresGatewayAuditRepository implements GatewayAuditRepository {
  public constructor(
    private readonly database: PgDatabase,
    private readonly checksumService: AuditChecksumService
  ) {}

  public async append(input: GatewayAuditInput, client?: PoolClient): Promise<GatewayAuditRecord> {
    const executor = client ?? this.database.pool;
    const previous = await executor.query<PreviousChecksumRow>(
      `
        SELECT checksum
        FROM gateway_request_audit
        ORDER BY sequence_no DESC
        LIMIT 1
      `
    );

    const occurredAt = new Date();
    const previousChecksum = previous.rows[0]?.checksum ?? null;
    const checksum = this.checksumService.compute(input, previousChecksum, occurredAt);
    const inserted = await executor.query<GatewayAuditRow>(
      `
        INSERT INTO gateway_request_audit (
          request_id,
          tenant_id,
          principal_sub,
          upstream_service,
          method,
          route_path,
          upstream_url,
          status_code,
          duration_ms,
          response_headers,
          occurred_at,
          previous_checksum,
          checksum
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11, $12, $13)
        RETURNING *
      `,
      [
        input.requestId,
        input.tenantId,
        input.principalSub,
        input.upstreamService,
        input.method,
        input.routePath,
        input.upstreamUrl,
        input.statusCode,
        input.durationMs,
        JSON.stringify(input.responseHeaders),
        occurredAt,
        previousChecksum,
        checksum
      ]
    );

    return mapAuditRecord(inserted.rows[0]!);
  }

  public async listRecent(limit: number, client?: PoolClient): Promise<GatewayAuditRecord[]> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<GatewayAuditRow>(
      `
        SELECT *
        FROM gateway_request_audit
        ORDER BY sequence_no DESC
        LIMIT $1
      `,
      [limit]
    );

    return result.rows.map(mapAuditRecord);
  }
}

const mapAuditRecord = (row: GatewayAuditRow): GatewayAuditRecord => ({
  checksum: row.checksum,
  durationMs: row.duration_ms,
  eventId: row.event_id,
  method: row.method,
  occurredAt: row.occurred_at,
  previousChecksum: row.previous_checksum,
  principalSub: row.principal_sub,
  requestId: row.request_id,
  responseHeaders: row.response_headers,
  routePath: row.route_path,
  statusCode: row.status_code,
  tenantId: row.tenant_id,
  upstreamService: row.upstream_service,
  upstreamUrl: row.upstream_url
});
