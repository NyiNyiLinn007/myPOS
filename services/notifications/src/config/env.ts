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
  authJwtIssuer: string;
  authJwtAudience: string;
  authJwtPublicKeyPemBase64?: string | undefined;
  deliveryTimeoutMs: number;
  deliveryRetryDelayMs: number;
  notificationsEncryptionKeyBase64?: string | undefined;
  kmsKeyAlias: string;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(4006),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:4006'),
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
  AUTH_JWT_ISSUER: z.string().min(1),
  AUTH_JWT_AUDIENCE: z.string().min(1),
  AUTH_JWT_PUBLIC_KEY_PEM_BASE64: z.string().optional(),
  DELIVERY_TIMEOUT_MS: z.coerce.number().int().positive().max(120000).default(5000),
  DELIVERY_RETRY_DELAY_MS: z.coerce.number().int().positive().max(86400000).default(300000),
  NOTIFICATIONS_ENCRYPTION_KEY_BASE64: z.string().optional(),
  KMS_KEY_ALIAS: z.string().min(1).default('alias/enterprise-pos-notifications')
});

export const loadConfig = (source: NodeJS.ProcessEnv = process.env): AppConfig => {
  const parsed = envSchema.parse(source);

  return {
    allowInsecureDevAuth: parsed.ALLOW_INSECURE_DEV_AUTH,
    authJwtAudience: parsed.AUTH_JWT_AUDIENCE,
    authJwtIssuer: parsed.AUTH_JWT_ISSUER,
    authJwtPublicKeyPemBase64: parsed.AUTH_JWT_PUBLIC_KEY_PEM_BASE64,
    corsOrigins: parsed.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databasePoolMax: parsed.DATABASE_POOL_MAX,
    databaseSsl: parsed.DATABASE_SSL,
    databaseUrl: parsed.DATABASE_URL,
    deliveryRetryDelayMs: parsed.DELIVERY_RETRY_DELAY_MS,
    deliveryTimeoutMs: parsed.DELIVERY_TIMEOUT_MS,
    host: parsed.HOST,
    kmsKeyAlias: parsed.KMS_KEY_ALIAS,
    logLevel: parsed.LOG_LEVEL,
    nodeEnv: parsed.NODE_ENV,
    notificationsEncryptionKeyBase64: parsed.NOTIFICATIONS_ENCRYPTION_KEY_BASE64,
    port: parsed.PORT,
    publicBaseUrl: parsed.PUBLIC_BASE_URL
  };
};
