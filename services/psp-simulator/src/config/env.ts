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
  allowInsecureDevAuth: boolean;
  simulatorApiKey?: string | undefined;
  simulatorWebhookSecret: string;
  outboundTimeoutMs: number;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(4010),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:4010'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().max(100).default(20),
  DATABASE_SSL: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('false'),
  ALLOW_INSECURE_DEV_AUTH: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('true'),
  SIMULATOR_API_KEY: z.string().optional(),
  SIMULATOR_WEBHOOK_SECRET: z.string().min(1).default('simulator-secret'),
  OUTBOUND_TIMEOUT_MS: z.coerce.number().int().positive().max(120000).default(10000)
});

export const loadConfig = (source: NodeJS.ProcessEnv = process.env): AppConfig => {
  const parsed = envSchema.parse(source);

  return {
    allowInsecureDevAuth: parsed.ALLOW_INSECURE_DEV_AUTH,
    corsOrigins: parsed.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databasePoolMax: parsed.DATABASE_POOL_MAX,
    databaseSsl: parsed.DATABASE_SSL,
    databaseUrl: parsed.DATABASE_URL,
    host: parsed.HOST,
    logLevel: parsed.LOG_LEVEL,
    nodeEnv: parsed.NODE_ENV,
    outboundTimeoutMs: parsed.OUTBOUND_TIMEOUT_MS,
    port: parsed.PORT,
    publicBaseUrl: parsed.PUBLIC_BASE_URL,
    simulatorApiKey: parsed.SIMULATOR_API_KEY,
    simulatorWebhookSecret: parsed.SIMULATOR_WEBHOOK_SECRET
  };
};
