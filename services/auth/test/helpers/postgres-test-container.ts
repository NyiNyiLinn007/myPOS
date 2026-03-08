import { readFile, readdir } from 'fs/promises';
import { join } from 'path';

import { PostgreSqlContainer, type StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { Pool } from 'pg';

import type { AppConfig } from '../../src/config/env';
import { createTestConfig } from './base-config';

export interface IntegrationHarness {
  config: AppConfig;
  pool: Pool;
  stop: () => Promise<void>;
}

const migrationsDirectory = join(__dirname, '..', '..', 'db', 'migrations');

export const startIntegrationHarness = async (): Promise<IntegrationHarness> => {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    'postgres:16-alpine'
  ).start();

  const pool = new Pool({
    connectionString: container.getConnectionUri()
  });

  const migrationFiles = (await readdir(migrationsDirectory)).sort();

  for (const file of migrationFiles) {
    const sql = await readFile(join(migrationsDirectory, file), 'utf8');
    await pool.query(sql);
  }

  return {
    config: createTestConfig({
      databaseUrl: container.getConnectionUri()
    }),
    pool,
    stop: async () => {
      await pool.end();
      await (container as unknown as { stop: () => Promise<void> }).stop();
    }
  };
};

export const resetDatabase = async (pool: Pool): Promise<void> => {
  await pool.query(`
    TRUNCATE TABLE
      outbox_events,
      audit_log,
      refresh_tokens,
      oauth_clients,
      user_roles,
      role_permissions,
      users,
      roles,
      permissions,
      tenants
    RESTART IDENTITY CASCADE
  `);

  const migrationFiles = (await readdir(migrationsDirectory))
    .filter((file) => file.startsWith('0002'))
    .sort();

  for (const file of migrationFiles) {
    const sql = await readFile(join(migrationsDirectory, file), 'utf8');
    await pool.query(sql);
  }
};
