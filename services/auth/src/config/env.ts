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
  allowBootstrapTenant: boolean;
  allowSelfRegistration: boolean;
  jwtIssuer: string;
  jwtAudience: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  tokenHashSecret: string;
  privateKeyPemBase64?: string | undefined;
  publicKeyPemBase64?: string | undefined;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(4001),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),
  PUBLIC_BASE_URL: z.string().url().default('http://localhost:4001'),
  CORS_ORIGINS: z.string().default('http://localhost:3000,http://localhost:5173'),
  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().max(100).default(20),
  DATABASE_SSL: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('false'),
  ALLOW_BOOTSTRAP_TENANT: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('false'),
  ALLOW_SELF_REGISTRATION: z
    .string()
    .transform((value) => value.toLowerCase() === 'true')
    .default('false'),
  AUTH_JWT_ISSUER: z.string().min(1),
  AUTH_JWT_AUDIENCE: z.string().min(1),
  AUTH_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  AUTH_REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(2_592_000),
  AUTH_TOKEN_HASH_SECRET: z.string().min(32),
  AUTH_PRIVATE_KEY_PEM_BASE64: z.string().optional(),
  AUTH_PUBLIC_KEY_PEM_BASE64: z.string().optional()
});

export const loadConfig = (source: NodeJS.ProcessEnv = process.env): AppConfig => {
  const parsed = envSchema.parse(source);

  return {
    accessTokenTtlSeconds: parsed.AUTH_ACCESS_TOKEN_TTL_SECONDS,
    allowBootstrapTenant: parsed.ALLOW_BOOTSTRAP_TENANT,
    allowSelfRegistration: parsed.ALLOW_SELF_REGISTRATION,
    corsOrigins: parsed.CORS_ORIGINS.split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
    databasePoolMax: parsed.DATABASE_POOL_MAX,
    databaseSsl: parsed.DATABASE_SSL,
    databaseUrl: parsed.DATABASE_URL,
    host: parsed.HOST,
    jwtAudience: parsed.AUTH_JWT_AUDIENCE,
    jwtIssuer: parsed.AUTH_JWT_ISSUER,
    logLevel: parsed.LOG_LEVEL,
    nodeEnv: parsed.NODE_ENV,
    port: parsed.PORT,
    privateKeyPemBase64: parsed.AUTH_PRIVATE_KEY_PEM_BASE64,
    publicBaseUrl: parsed.PUBLIC_BASE_URL,
    publicKeyPemBase64: parsed.AUTH_PUBLIC_KEY_PEM_BASE64,
    refreshTokenTtlSeconds: parsed.AUTH_REFRESH_TOKEN_TTL_SECONDS,
    tokenHashSecret: parsed.AUTH_TOKEN_HASH_SECRET
  };
};
