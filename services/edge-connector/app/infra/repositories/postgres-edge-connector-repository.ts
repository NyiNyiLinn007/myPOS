import type { PoolClient } from 'pg';

import type {
  CommandAuditRecord,
  EdgeClientRecord,
  EdgeSessionContext,
  EdgeSessionRecord
} from '../../domain/models';
import type { PgDatabase } from '../database';

import type {
  CreateEdgeSessionInput,
  EdgeConnectorRepository,
  UpsertEdgeClientInput
} from './contracts';

type EdgeClientRow = {
  id: string;
  workstation_id: string;
  client_name: string;
  allowed_origins: string[];
  scopes: string[];
  token_hash: string;
  last_used_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type EdgeSessionRow = {
  id: string;
  client_id: string;
  session_hash: string;
  expires_at: Date;
  created_at: Date;
  last_used_at: Date | null;
  revoked_at: Date | null;
};

type SessionContextRow = EdgeSessionRow &
  EdgeClientRow & {
    session_id: string;
    session_last_used_at: Date | null;
    session_created_at: Date;
    session_expires_at: Date;
    session_revoked_at: Date | null;
    client_id_ref: string;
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

export class PostgresEdgeConnectorRepository implements EdgeConnectorRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async upsertClient(input: UpsertEdgeClientInput, client: PoolClient): Promise<EdgeClientRecord> {
    const result = await client.query<EdgeClientRow>(
      `
        INSERT INTO edge_clients (
          workstation_id,
          client_name,
          allowed_origins,
          scopes,
          token_hash
        )
        VALUES ($1, $2, $3::JSONB, $4::JSONB, $5)
        ON CONFLICT (workstation_id, client_name)
        DO UPDATE
        SET
          allowed_origins = EXCLUDED.allowed_origins,
          scopes = EXCLUDED.scopes,
          token_hash = EXCLUDED.token_hash,
          last_used_at = NULL
        RETURNING *
      `,
      [
        input.workstationId,
        input.clientName,
        JSON.stringify(input.allowedOrigins),
        JSON.stringify(input.scopes),
        input.tokenHash
      ]
    );

    return mapClient(result.rows[0]!);
  }

  public async getClientByTokenHash(
    tokenHash: string,
    client?: PoolClient
  ): Promise<EdgeClientRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<EdgeClientRow>(
      `
        SELECT *
        FROM edge_clients
        WHERE token_hash = $1
      `,
      [tokenHash]
    );

    return result.rows[0] ? mapClient(result.rows[0]) : null;
  }

  public async getClientById(clientId: string, client?: PoolClient): Promise<EdgeClientRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<EdgeClientRow>(
      `
        SELECT *
        FROM edge_clients
        WHERE id = $1
      `,
      [clientId]
    );

    return result.rows[0] ? mapClient(result.rows[0]) : null;
  }

  public async touchClientLastUsed(clientId: string, usedAt: Date, client?: PoolClient): Promise<void> {
    const executor = client ?? this.database.pool;
    await executor.query(
      `
        UPDATE edge_clients
        SET last_used_at = $1
        WHERE id = $2
      `,
      [usedAt, clientId]
    );
  }

  public async createSession(input: CreateEdgeSessionInput, client: PoolClient): Promise<EdgeSessionRecord> {
    const result = await client.query<EdgeSessionRow>(
      `
        INSERT INTO edge_sessions (
          client_id,
          session_hash,
          expires_at
        )
        VALUES ($1, $2, $3)
        RETURNING *
      `,
      [input.clientId, input.sessionHash, input.expiresAt]
    );

    return mapSession(result.rows[0]!);
  }

  public async getActiveSessionByHash(
    sessionHash: string,
    client?: PoolClient
  ): Promise<EdgeSessionContext | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SessionContextRow>(
      `
        SELECT
          s.id AS session_id,
          s.client_id AS client_id_ref,
          s.session_hash,
          s.expires_at AS session_expires_at,
          s.created_at AS session_created_at,
          s.last_used_at AS session_last_used_at,
          s.revoked_at AS session_revoked_at,
          c.id,
          c.workstation_id,
          c.client_name,
          c.allowed_origins,
          c.scopes,
          c.token_hash,
          c.last_used_at,
          c.created_at,
          c.updated_at
        FROM edge_sessions s
        INNER JOIN edge_clients c
          ON c.id = s.client_id
        WHERE s.session_hash = $1
          AND s.revoked_at IS NULL
          AND s.expires_at > NOW()
      `,
      [sessionHash]
    );

    const row = result.rows[0];

    if (!row) {
      return null;
    }

    return {
      client: {
        allowedOrigins: row.allowed_origins,
        clientName: row.client_name,
        createdAt: row.created_at,
        id: row.id,
        lastUsedAt: row.last_used_at,
        scopes: row.scopes,
        tokenHash: row.token_hash,
        updatedAt: row.updated_at,
        workstationId: row.workstation_id
      },
      session: {
        clientId: row.client_id_ref,
        createdAt: row.session_created_at,
        expiresAt: row.session_expires_at,
        id: row.session_id,
        lastUsedAt: row.session_last_used_at,
        revokedAt: row.session_revoked_at,
        sessionHash: row.session_hash
      }
    };
  }

  public async touchSessionLastUsed(sessionId: string, usedAt: Date, client?: PoolClient): Promise<void> {
    const executor = client ?? this.database.pool;
    await executor.query(
      `
        UPDATE edge_sessions
        SET last_used_at = $1
        WHERE id = $2
      `,
      [usedAt, sessionId]
    );
  }

  public async listCommandAudit(
    limit: number,
    clientId?: string | undefined,
    client?: PoolClient
  ): Promise<CommandAuditRecord[]> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<CommandAuditRow>(
      `
        SELECT *
        FROM edge_command_audit
        WHERE ($1::UUID IS NULL OR client_id = $1::UUID)
        ORDER BY sequence_no DESC
        LIMIT $2
      `,
      [clientId ?? null, limit]
    );

    return result.rows.map(mapCommandAudit);
  }
}

const mapClient = (row: EdgeClientRow): EdgeClientRecord => ({
  allowedOrigins: row.allowed_origins,
  clientName: row.client_name,
  createdAt: row.created_at,
  id: row.id,
  lastUsedAt: row.last_used_at,
  scopes: row.scopes,
  tokenHash: row.token_hash,
  updatedAt: row.updated_at,
  workstationId: row.workstation_id
});

const mapSession = (row: EdgeSessionRow): EdgeSessionRecord => ({
  clientId: row.client_id,
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  id: row.id,
  lastUsedAt: row.last_used_at,
  revokedAt: row.revoked_at,
  sessionHash: row.session_hash
});

const mapCommandAudit = (row: CommandAuditRow): CommandAuditRecord => ({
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
});
