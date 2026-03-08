import type { PoolClient } from 'pg';

import type { OAuthClientRecord } from '../../domain/models';
import type { PgDatabase } from '../database';
import type { CreateOAuthClientInput, OAuthClientRepository } from './contracts';

interface OAuthClientRow {
  id: string;
  tenant_id: string;
  client_id: string;
  client_secret_hash: string;
  scopes: string[];
  status: 'active' | 'disabled';
  created_at: Date;
  updated_at: Date;
}

const mapClientRow = (row: OAuthClientRow): OAuthClientRecord => ({
  clientId: row.client_id,
  clientSecretHash: row.client_secret_hash,
  createdAt: row.created_at,
  id: row.id,
  scopes: row.scopes,
  status: row.status,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

export class PostgresOAuthClientRepository implements OAuthClientRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async create(
    input: CreateOAuthClientInput,
    client?: PoolClient
  ): Promise<OAuthClientRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<OAuthClientRow>(
      `
        INSERT INTO oauth_clients (tenant_id, client_id, client_secret_hash, scopes)
        VALUES ($1, $2, $3, $4::TEXT[])
        RETURNING
          id,
          tenant_id,
          client_id,
          client_secret_hash,
          scopes,
          status,
          created_at,
          updated_at
      `,
      [input.tenantId, input.clientId, input.clientSecretHash, input.scopes]
    );

    const row = result.rows[0];

    if (!row) {
      throw new Error('OAuth client insert did not return a row.');
    }

    return mapClientRow(row);
  }

  public async findByClientId(
    clientId: string,
    client?: PoolClient
  ): Promise<OAuthClientRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<OAuthClientRow>(
      `
        SELECT
          id,
          tenant_id,
          client_id,
          client_secret_hash,
          scopes,
          status,
          created_at,
          updated_at
        FROM oauth_clients
        WHERE client_id = $1
      `,
      [clientId]
    );

    return result.rows[0] ? mapClientRow(result.rows[0]) : null;
  }
}
