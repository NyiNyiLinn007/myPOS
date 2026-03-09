import type { AppConfig } from '../../src/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureDevAuth: true,
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/psp_simulator_test',
  host: '127.0.0.1',
  logLevel: 'silent',
  nodeEnv: 'test',
  outboundTimeoutMs: 5_000,
  port: 4010,
  publicBaseUrl: 'http://localhost:4010',
  simulatorApiKey: 'sim-api-key',
  simulatorWebhookSecret: 'simulator-secret',
  ...overrides
});
