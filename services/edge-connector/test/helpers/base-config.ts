import type { AppConfig } from '../../app/config/env';

export const createTestConfig = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  allowInsecureLocalTransport: true,
  allowSimulatedHardware: true,
  corsOrigins: ['http://localhost:3000'],
  databasePoolMax: 5,
  databaseSsl: false,
  databaseUrl: 'postgres://postgres:postgres@localhost:5432/edge_connector_test',
  host: '127.0.0.1',
  kmsKeyAlias: 'alias/enterprise-pos-edge-test',
  logLevel: 'silent',
  nativeHelperCommand: undefined,
  nodeEnv: 'test',
  pairingCode: 'local-pairing-code-change-me',
  port: 4011,
  publicBaseUrl: 'http://127.0.0.1:4011',
  sessionTtlMinutes: 30,
  tokenPepper: 'test-token-pepper-for-edge-connector',
  workstationId: 'register-1',
  ...overrides
});
