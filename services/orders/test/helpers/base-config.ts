import type { AppConfig } from '../../src/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureDevAuth: true,
  authJwtAudience: 'enterprise-pos',
  authJwtIssuer: 'enterprise-pos-auth',
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/orders_test',
  host: '127.0.0.1',
  logLevel: 'silent',
  nodeEnv: 'test',
  port: 4003,
  publicBaseUrl: 'http://localhost:4003',
  ...overrides
});
