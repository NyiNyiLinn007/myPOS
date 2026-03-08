import type { PoolClient } from 'pg';

import type { RoleName, UserProfile, UserRecord } from '../../domain/models';
import type { PgDatabase } from '../database';
import type { CreateUserInput, UserRepository } from './contracts';

interface UserRow {
  id: string;
  tenant_id: string;
  email: string;
  given_name: string;
  family_name: string;
  password_hash: string;
  status: 'active' | 'disabled';
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

interface UserProfileRow {
  id: string;
  tenant_id: string;
  tenant_slug: string;
  tenant_name: string;
  email: string;
  given_name: string;
  family_name: string;
  status: 'active' | 'disabled';
  roles: RoleName[] | null;
}

const mapUserRow = (row: UserRow): UserRecord => ({
  createdAt: row.created_at,
  email: row.email,
  familyName: row.family_name,
  givenName: row.given_name,
  id: row.id,
  lastLoginAt: row.last_login_at,
  passwordHash: row.password_hash,
  status: row.status,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

export class PostgresUserRepository implements UserRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async create(input: CreateUserInput, client?: PoolClient): Promise<UserRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<UserRow>(
      `
        INSERT INTO users (
          tenant_id,
          email,
          given_name,
          family_name,
          password_hash
        )
        VALUES ($1, $2, $3, $4, $5)
        RETURNING
          id,
          tenant_id,
          email,
          given_name,
          family_name,
          password_hash,
          status,
          last_login_at,
          created_at,
          updated_at
      `,
      [input.tenantId, input.email, input.givenName, input.familyName, input.passwordHash]
    );

    const row = result.rows[0];

    if (!row) {
      throw new Error('User insert did not return a row.');
    }

    return mapUserRow(row);
  }

  public async findByEmail(
    tenantId: string,
    email: string,
    client?: PoolClient
  ): Promise<UserRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<UserRow>(
      `
        SELECT
          id,
          tenant_id,
          email,
          given_name,
          family_name,
          password_hash,
          status,
          last_login_at,
          created_at,
          updated_at
        FROM users
        WHERE tenant_id = $1 AND email = $2
      `,
      [tenantId, email]
    );

    return result.rows[0] ? mapUserRow(result.rows[0]) : null;
  }

  public async findById(id: string, client?: PoolClient): Promise<UserRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<UserRow>(
      `
        SELECT
          id,
          tenant_id,
          email,
          given_name,
          family_name,
          password_hash,
          status,
          last_login_at,
          created_at,
          updated_at
        FROM users
        WHERE id = $1
      `,
      [id]
    );

    return result.rows[0] ? mapUserRow(result.rows[0]) : null;
  }

  public async getProfile(id: string, client?: PoolClient): Promise<UserProfile | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<UserProfileRow>(
      `
        SELECT
          users.id,
          users.tenant_id,
          tenants.slug AS tenant_slug,
          tenants.name AS tenant_name,
          users.email,
          users.given_name,
          users.family_name,
          users.status,
          COALESCE(
            ARRAY_REMOVE(ARRAY_AGG(DISTINCT roles.name), NULL),
            '{}'
          )::TEXT[] AS roles
        FROM users
        JOIN tenants ON tenants.id = users.tenant_id
        LEFT JOIN user_roles ON user_roles.user_id = users.id
        LEFT JOIN roles ON roles.id = user_roles.role_id
        WHERE users.id = $1
        GROUP BY users.id, tenants.slug, tenants.name
      `,
      [id]
    );

    const row = result.rows[0];

    if (!row) {
      return null;
    }

    return {
      email: row.email,
      familyName: row.family_name,
      givenName: row.given_name,
      id: row.id,
      roles: (row.roles ?? []) as RoleName[],
      status: row.status,
      tenantId: row.tenant_id,
      tenantName: row.tenant_name,
      tenantSlug: row.tenant_slug
    };
  }

  public async listRoles(userId: string, client?: PoolClient): Promise<RoleName[]> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<{ name: RoleName }>(
      `
        SELECT roles.name
        FROM user_roles
        JOIN roles ON roles.id = user_roles.role_id
        WHERE user_roles.user_id = $1
        ORDER BY roles.name ASC
      `,
      [userId]
    );

    return result.rows.map((row) => row.name);
  }

  public async assignRoles(
    userId: string,
    tenantId: string,
    roles: RoleName[],
    grantedBy: string | null,
    client?: PoolClient
  ): Promise<RoleName[]> {
    const executor = client ?? this.database.pool;
    const deduplicatedRoles = [...new Set(roles)];

    await executor.query(
      `
        INSERT INTO user_roles (user_id, role_id, granted_by)
        SELECT $1, roles.id, $3
        FROM roles
        WHERE roles.name = ANY($2::TEXT[])
          AND (roles.tenant_id = $4 OR roles.tenant_id IS NULL)
        ON CONFLICT DO NOTHING
      `,
      [userId, deduplicatedRoles, grantedBy, tenantId]
    );

    return this.listRoles(userId, client);
  }

  public async touchLastLogin(userId: string, client?: PoolClient): Promise<void> {
    const executor = client ?? this.database.pool;
    await executor.query(
      `
        UPDATE users
        SET last_login_at = NOW()
        WHERE id = $1
      `,
      [userId]
    );
  }
}
