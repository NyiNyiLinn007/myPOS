import type { PoolClient } from 'pg';

import type { TenantRecord } from '../../domain/models';
import type { PgDatabase } from '../database';
import type { CreateTenantInput, TenantRepository } from './contracts';

interface TenantRow {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  created_at: Date;
  updated_at: Date;
}

const mapTenantRow = (row: TenantRow): TenantRecord => ({
  createdAt: row.created_at,
  id: row.id,
  name: row.name,
  slug: row.slug,
  status: row.status,
  updatedAt: row.updated_at
});

export class PostgresTenantRepository implements TenantRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async create(input: CreateTenantInput, client?: PoolClient): Promise<TenantRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<TenantRow>(
      `
        INSERT INTO tenants (slug, name)
        VALUES ($1, $2)
        RETURNING id, slug, name, status, created_at, updated_at
      `,
      [input.slug, input.name]
    );

    const row = result.rows[0];

    if (!row) {
      throw new Error('Tenant insert did not return a row.');
    }

    return mapTenantRow(row);
  }

  public async findById(id: string, client?: PoolClient): Promise<TenantRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<TenantRow>(
      `
        SELECT id, slug, name, status, created_at, updated_at
        FROM tenants
        WHERE id = $1
      `,
      [id]
    );

    return result.rows[0] ? mapTenantRow(result.rows[0]) : null;
  }

  public async findBySlug(slug: string, client?: PoolClient): Promise<TenantRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<TenantRow>(
      `
        SELECT id, slug, name, status, created_at, updated_at
        FROM tenants
        WHERE slug = $1
      `,
      [slug]
    );

    return result.rows[0] ? mapTenantRow(result.rows[0]) : null;
  }
}
