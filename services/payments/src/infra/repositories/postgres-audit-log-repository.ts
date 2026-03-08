import type { PoolClient } from 'pg';

import type { AuditLogInput } from '../../domain/models';
import { AuditChecksumService } from '../audit-checksum-service';
import type { PgDatabase } from '../database';

import type { AuditLogRepository } from './contracts';

interface AuditChecksumRow {
  checksum: string | null;
}

export class PostgresAuditLogRepository implements AuditLogRepository {
  public constructor(
    private readonly database: PgDatabase,
    private readonly checksumService: AuditChecksumService
  ) {}

  public async append(input: AuditLogInput, client?: PoolClient): Promise<void> {
    const executor = client ?? this.database.pool;
    const occurredAt = new Date();

    await executor.query('SELECT pg_advisory_xact_lock($1)', [430_004]);

    const previousChecksumResult = await executor.query<AuditChecksumRow>(
      `
        SELECT checksum
        FROM audit_log
        ORDER BY sequence_no DESC
        LIMIT 1
      `
    );

    const previousChecksum = previousChecksumResult.rows[0]?.checksum ?? null;
    const checksum = this.checksumService.compute(input, previousChecksum, occurredAt);

    await executor.query(
      `
        INSERT INTO audit_log (
          tenant_id,
          aggregate_type,
          aggregate_id,
          actor_type,
          actor_id,
          action,
          payload,
          ip_address,
          user_agent,
          occurred_at,
          previous_checksum,
          checksum
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, $8, $9, $10, $11, $12)
      `,
      [
        input.tenantId,
        input.aggregateType,
        input.aggregateId,
        input.actorType,
        input.actorId,
        input.action,
        JSON.stringify(input.payload),
        input.ipAddress ?? null,
        input.userAgent ?? null,
        occurredAt,
        previousChecksum,
        checksum
      ]
    );
  }
}
