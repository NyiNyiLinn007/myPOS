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

export const startIntegrationHarness = async (
  overrides: Partial<AppConfig> = {}
): Promise<IntegrationHarness> => {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    'postgres:16-alpine'
  ).start();

  const pool = new Pool({
    connectionString: container.getConnectionUri()
  });

  for (const file of (await readdir(migrationsDirectory)).sort()) {
    const sql = await readFile(join(migrationsDirectory, file), 'utf8');
    await pool.query(sql);
  }

  return {
    config: createTestConfig({
      databaseUrl: container.getConnectionUri(),
      ...overrides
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
      reconciliation_snapshots,
      reconciliation_discrepancies,
      settlement_entries,
      settlement_imports,
      expected_transactions,
      reconciliation_batches
    RESTART IDENTITY CASCADE
  `);
};
