import type { AppConfig } from '../../src/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureDevAuth: true,
  authJwtAudience: 'enterprise-pos',
  authJwtIssuer: 'enterprise-pos-auth',
  authJwtPublicKeyPemBase64: undefined,
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/reconciliation_test',
  host: '127.0.0.1',
  kmsKeyAlias: 'alias/enterprise-pos-reconciliation-test',
  logLevel: 'silent',
  nodeEnv: 'test',
  port: 4005,
  publicBaseUrl: 'http://localhost:4005',
  ...overrides
});
