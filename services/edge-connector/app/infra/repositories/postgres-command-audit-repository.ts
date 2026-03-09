import type { PoolClient } from 'pg';

import type { CommandAuditInput, CommandAuditRecord } from '../../domain/models';
import type { PgDatabase } from '../database';
import { AuditChecksumService } from '../audit-checksum-service';

import type { CommandAuditRepository } from './contracts';

type PreviousChecksumRow = {
  checksum: string | null;
};

type CommandAuditRow = {
  event_id: string;
  client_id: string | null;
  session_id: string | null;
  command_name: string;
  device_type: string;
  device_id: string;
  status: 'success' | 'failed' | 'rejected';
  request_payload: Record<string, unknown>;
  response_payload: Record<string, unknown> | null;
  error_code: string | null;
  occurred_at: Date;
  previous_checksum: string | null;
  checksum: string;
};

export class PostgresCommandAuditRepository implements CommandAuditRepository {
  public constructor(
    private readonly database: PgDatabase,
    private readonly checksumService: AuditChecksumService
  ) {}

  public async append(input: CommandAuditInput, client?: PoolClient): Promise<CommandAuditRecord> {
    const executor = client ?? this.database.pool;
    const previous = await executor.query<PreviousChecksumRow>(
      `
        SELECT checksum
        FROM edge_command_audit
        ORDER BY sequence_no DESC
        LIMIT 1
      `
    );

    const occurredAt = new Date();
    const previousChecksum = previous.rows[0]?.checksum ?? null;
    const checksum = this.checksumService.compute(input, previousChecksum, occurredAt);
    const inserted = await executor.query<CommandAuditRow>(
      `
        INSERT INTO edge_command_audit (
          client_id,
          session_id,
          command_name,
          device_type,
          device_id,
          status,
          request_payload,
          response_payload,
          error_code,
          occurred_at,
          previous_checksum,
          checksum
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, $8::JSONB, $9, $10, $11, $12)
        RETURNING *
      `,
      [
        input.clientId,
        input.sessionId,
        input.commandName,
        input.deviceType,
        input.deviceId,
        input.status,
        JSON.stringify(input.requestPayload),
        JSON.stringify(input.responsePayload),
        input.errorCode,
        occurredAt,
        previousChecksum,
        checksum
      ]
    );

    const row = inserted.rows[0]!;

    return {
      checksum: row.checksum,
      clientId: row.client_id,
      commandName: row.command_name,
      deviceId: row.device_id,
      deviceType: row.device_type as CommandAuditRecord['deviceType'],
      errorCode: row.error_code,
      eventId: row.event_id,
      occurredAt: row.occurred_at,
      previousChecksum: row.previous_checksum,
      requestPayload: row.request_payload,
      responsePayload: row.response_payload,
      sessionId: row.session_id,
      status: row.status
    };
  }
}
