import type { AppConfig } from '../../src/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureDevAuth: true,
  authJwtAudience: 'enterprise-pos',
  authJwtIssuer: 'enterprise-pos-auth',
  authJwtPublicKeyPemBase64: undefined,
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/gateway_test',
  host: '127.0.0.1',
  kmsKeyAlias: 'alias/enterprise-pos-api-gateway',
  logLevel: 'silent',
  nodeEnv: 'test',
  outboundTimeoutMs: 5_000,
  port: 4000,
  publicBaseUrl: 'http://localhost:4000',
  upstreams: {
    auth: 'http://127.0.0.1:4101',
    catalog: 'http://127.0.0.1:4102',
    notifications: 'http://127.0.0.1:4106',
    orders: 'http://127.0.0.1:4103',
    payments: 'http://127.0.0.1:4104',
    reconciliation: 'http://127.0.0.1:4105'
  },
  ...overrides
});
