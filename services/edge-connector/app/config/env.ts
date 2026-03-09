import { z } from 'zod';

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'staging' | 'production';
  host: string;
  port: number;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  publicBaseUrl: string;
  corsOrigins: string[];
  databaseUrl: string;
  databasePoolMax: number;
  databaseSsl: boolean;
  allowInsecureLocalTransport: boolean;
  workstationId: string;
  pairingCode: string;
  tokenPepper: string;
  sessionTtlMinutes: number;
  allowSimulatedHardware: boolean;
  nativeHelperCommand?: string | undefined;
  kmsKeyAlias: string;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'),
  PORT: z.coerce.number().int().positive().default(4011),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  PUBLIC_BASE_URL: z.string().url().default('http://127.0.0.1:4011'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().max(100).default(20),
  DATABASE_SSL: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('false'),
  ALLOW_INSECURE_LOCAL_TRANSPORT: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('true'),
  EDGE_WORKSTATION_ID: z.string().min(1).max(128),
  EDGE_PAIRING_CODE: z.string().min(8).max(256),
  EDGE_TOKEN_PEPPER: z.string().min(16).max(512),
  EDGE_SESSION_TTL_MINUTES: z.coerce.number().int().positive().max(1_440).default(30),
  ALLOW_SIMULATED_HARDWARE: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('true'),
  NATIVE_HELPER_COMMAND: z.string().optional(),
  KMS_KEY_ALIAS: z.string().min(1).default('alias/enterprise-pos-edge')
});

export const loadConfig = (source: NodeJS.ProcessEnv = process.env): AppConfig => {
  const parsed = envSchema.parse(source);

  return {
    allowInsecureLocalTransport: parsed.ALLOW_INSECURE_LOCAL_TRANSPORT,
    allowSimulatedHardware: parsed.ALLOW_SIMULATED_HARDWARE,
    corsOrigins: parsed.CORS_ORIGINS.split(',').map((value) => value.trim()).filter(Boolean),
    databasePoolMax: parsed.DATABASE_POOL_MAX,
    databaseSsl: parsed.DATABASE_SSL,
    databaseUrl: parsed.DATABASE_URL,
    host: parsed.HOST,
    kmsKeyAlias: parsed.KMS_KEY_ALIAS,
    logLevel: parsed.LOG_LEVEL,
    nativeHelperCommand: parsed.NATIVE_HELPER_COMMAND,
    nodeEnv: parsed.NODE_ENV,
    pairingCode: parsed.EDGE_PAIRING_CODE,
    port: parsed.PORT,
    publicBaseUrl: parsed.PUBLIC_BASE_URL,
    sessionTtlMinutes: parsed.EDGE_SESSION_TTL_MINUTES,
    tokenPepper: parsed.EDGE_TOKEN_PEPPER,
    workstationId: parsed.EDGE_WORKSTATION_ID
  };
};
