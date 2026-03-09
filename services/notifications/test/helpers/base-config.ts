import type { AppConfig } from '../../src/config/env';

const defaultEncryptionKey = Buffer.alloc(32, 7).toString('base64');

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureDevAuth: true,
  authJwtAudience: 'enterprise-pos',
  authJwtIssuer: 'enterprise-pos-auth',
  authJwtPublicKeyPemBase64: undefined,
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/notifications_test',
  deliveryRetryDelayMs: 10_000,
  deliveryTimeoutMs: 5_000,
  host: '127.0.0.1',
  kmsKeyAlias: 'alias/enterprise-pos-notifications-test',
  logLevel: 'silent',
  nodeEnv: 'test',
  notificationsEncryptionKeyBase64: defaultEncryptionKey,
  port: 4006,
  publicBaseUrl: 'http://localhost:4006',
  ...overrides
});
