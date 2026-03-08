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
  allowNegativeStock: boolean;
  allowInsecureDevAuth: boolean;
  authJwtIssuer: string;
  authJwtAudience: string;
  authJwtPublicKeyPemBase64?: string | undefined;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(4002),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:4002'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().max(100).default(20),
  DATABASE_SSL: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('false'),
  ALLOW_NEGATIVE_STOCK: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('false'),
  ALLOW_INSECURE_DEV_AUTH: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('true'),
  AUTH_JWT_ISSUER: z.string().min(1),
  AUTH_JWT_AUDIENCE: z.string().min(1),
  AUTH_JWT_PUBLIC_KEY_PEM_BASE64: z.string().optional()
});

export const loadConfig = (source: NodeJS.ProcessEnv = process.env): AppConfig => {
  const parsed = envSchema.parse(source);

  return {
    allowInsecureDevAuth: parsed.ALLOW_INSECURE_DEV_AUTH,
    allowNegativeStock: parsed.ALLOW_NEGATIVE_STOCK,
    authJwtAudience: parsed.AUTH_JWT_AUDIENCE,
    authJwtIssuer: parsed.AUTH_JWT_ISSUER,
    authJwtPublicKeyPemBase64: parsed.AUTH_JWT_PUBLIC_KEY_PEM_BASE64,
    corsOrigins: parsed.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databasePoolMax: parsed.DATABASE_POOL_MAX,
    databaseSsl: parsed.DATABASE_SSL,
    databaseUrl: parsed.DATABASE_URL,
    host: parsed.HOST,
    logLevel: parsed.LOG_LEVEL,
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    publicBaseUrl: parsed.PUBLIC_BASE_URL
  };
};
