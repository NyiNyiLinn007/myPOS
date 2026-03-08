import type { AppConfig } from '../../src/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  accessTokenTtlSeconds: 900,
  allowBootstrapTenant: true,
  allowSelfRegistration: false,
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/auth_test',
  host: '127.0.0.1',
  jwtAudience: 'enterprise-pos',
  jwtIssuer: 'enterprise-pos-auth',
  logLevel: 'silent',
  nodeEnv: 'test',
  port: 4001,
  publicBaseUrl: 'http://localhost:4001',
  refreshTokenTtlSeconds: 2_592_000,
  tokenHashSecret: 'test-token-hash-secret-that-is-long-enough',
  ...overrides
});
