import type { PoolClient } from 'pg';

import type { RefreshTokenRecord } from '../../domain/models';
import type { PgDatabase } from '../database';
import type { CreateRefreshTokenInput, RefreshTokenRepository } from './contracts';

interface RefreshTokenRow {
  id: string;
  tenant_id: string;
  user_id: string;
  session_id: string;
  family_id: string;
  token_hash: string;
  expires_at: Date;
  created_at: Date;
  used_at: Date | null;
  revoked_at: Date | null;
  replaced_by_token_id: string | null;
  revocation_reason: string | null;
  user_agent: string | null;
  ip_address: string | null;
}

const mapRefreshTokenRow = (row: RefreshTokenRow): RefreshTokenRecord => ({
  createdAt: row.created_at,
  expiresAt: row.expires_at,
  familyId: row.family_id,
  id: row.id,
  ipAddress: row.ip_address,
  replacedByTokenId: row.replaced_by_token_id,
  revocationReason: row.revocation_reason,
  revokedAt: row.revoked_at,
  sessionId: row.session_id,
  tenantId: row.tenant_id,
  tokenHash: row.token_hash,
  usedAt: row.used_at,
  userAgent: row.user_agent,
  userId: row.user_id
});

export class PostgresRefreshTokenRepository implements RefreshTokenRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async create(
    input: CreateRefreshTokenInput,
    client?: PoolClient
  ): Promise<RefreshTokenRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<RefreshTokenRow>(
      `
        INSERT INTO refresh_tokens (
          tenant_id,
          user_id,
          session_id,
          family_id,
          token_hash,
          expires_at,
          user_agent,
          ip_address
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING
          id,
          tenant_id,
          user_id,
          session_id,
          family_id,
          token_hash,
          expires_at,
          created_at,
          used_at,
          revoked_at,
          replaced_by_token_id,
          revocation_reason,
          user_agent,
          ip_address::TEXT AS ip_address
      `,
      [
        input.tenantId,
        input.userId,
        input.sessionId,
        input.familyId,
        input.tokenHash,
        input.expiresAt,
        input.userAgent ?? null,
        input.ipAddress ?? null
      ]
    );

    const row = result.rows[0];

    if (!row) {
      throw new Error('Refresh token insert did not return a row.');
    }

    return mapRefreshTokenRow(row);
  }

  public async findByFingerprintForUpdate(
    fingerprint: string,
    client: PoolClient
  ): Promise<RefreshTokenRecord | null> {
    const result = await client.query<RefreshTokenRow>(
      `
        SELECT
          id,
          tenant_id,
          user_id,
          session_id,
          family_id,
          token_hash,
          expires_at,
          created_at,
          used_at,
          revoked_at,
          replaced_by_token_id,
          revocation_reason,
          user_agent,
          ip_address::TEXT AS ip_address
        FROM refresh_tokens
        WHERE token_hash = $1
        FOR UPDATE
      `,
      [fingerprint]
    );

    return result.rows[0] ? mapRefreshTokenRow(result.rows[0]) : null;
  }

  public async markUsed(
    tokenId: string,
    replacedByTokenId: string,
    client: PoolClient
  ): Promise<void> {
    await client.query(
      `
        UPDATE refresh_tokens
        SET used_at = NOW(), replaced_by_token_id = $2
        WHERE id = $1
      `,
      [tokenId, replacedByTokenId]
    );
  }

  public async revokeFamily(familyId: string, reason: string, client: PoolClient): Promise<void> {
    await client.query(
      `
        UPDATE refresh_tokens
        SET revoked_at = NOW(), revocation_reason = $2
        WHERE family_id = $1 AND revoked_at IS NULL
      `,
      [familyId, reason]
    );
  }
}
