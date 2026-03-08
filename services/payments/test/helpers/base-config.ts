import type { AppConfig } from '../../src/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureDevAuth: true,
  authJwtAudience: 'enterprise-pos',
  authJwtIssuer: 'enterprise-pos-auth',
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/payments_test',
  host: '127.0.0.1',
  kmsKeyAlias: 'alias/enterprise-pos-payments',
  logLevel: 'silent',
  nodeEnv: 'test',
  outboundTimeoutMs: 5_000,
  port: 4004,
  publicBaseUrl: 'http://localhost:4004',
  simulatorApiKey: 'sim-api-key',
  simulatorBaseUrl: 'http://127.0.0.1:4010',
  simulatorWebhookSecret: 'simulator-secret',
  stripeApiBaseUrl: 'http://127.0.0.1:4020',
  stripeSecretKey: 'sk_test_example',
  stripeWebhookSecret: 'whsec_test_secret',
  ...overrides
});
