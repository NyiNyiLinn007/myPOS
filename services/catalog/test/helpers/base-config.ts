import type { AppConfig } from '../../src/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureDevAuth: true,
  allowNegativeStock: false,
  authJwtAudience: 'enterprise-pos',
  authJwtIssuer: 'enterprise-pos-auth',
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/catalog_test',
  host: '127.0.0.1',
  logLevel: 'silent',
  nodeEnv: 'test',
  port: 4002,
  publicBaseUrl: 'http://localhost:4002',
  ...overrides
});
