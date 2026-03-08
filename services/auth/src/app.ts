import Fastify from 'fastify';
import cors from '@fastify/cors';
import formbody from '@fastify/formbody';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';

import type { FastifyInstance } from 'fastify';

import type { AppConfig } from './config/env';
import { DomainError } from './domain/errors';
import { registerRoutes } from './http/routes';
import { AccessTokenService } from './infra/access-token-service';
import { AuditChecksumService } from './infra/audit-checksum-service';
import { PgDatabase } from './infra/database';
import { AuthMetrics } from './infra/metrics';
import { OpaqueTokenService } from './infra/opaque-token-service';
import { PasswordService } from './infra/password-service';
import { isUniqueViolation } from './infra/postgres-errors';
import { PostgresAuditLogRepository } from './infra/repositories/postgres-audit-log-repository';
import { PostgresOAuthClientRepository } from './infra/repositories/postgres-oauth-client-repository';
import { PostgresOutboxRepository } from './infra/repositories/postgres-outbox-repository';
import { PostgresRefreshTokenRepository } from './infra/repositories/postgres-refresh-token-repository';
import { PostgresTenantRepository } from './infra/repositories/postgres-tenant-repository';
import { PostgresUserRepository } from './infra/repositories/postgres-user-repository';
import type { ApplicationContext } from './application/context';

export const createApplicationContext = (config: AppConfig): ApplicationContext => {
  const database = new PgDatabase(config);
  const auditChecksumService = new AuditChecksumService();

  return {
    accessTokenService: new AccessTokenService(config),
    config,
    database,
    metrics: new AuthMetrics(),
    opaqueTokenService: new OpaqueTokenService(config.tokenHashSecret),
    passwordService: new PasswordService(),
    repositories: {
      auditLogs: new PostgresAuditLogRepository(database, auditChecksumService),
      oauthClients: new PostgresOAuthClientRepository(database),
      outbox: new PostgresOutboxRepository(database),
      refreshTokens: new PostgresRefreshTokenRepository(database),
      tenants: new PostgresTenantRepository(database),
      users: new PostgresUserRepository(database)
    }
  };
};

const resolveOrigins = (config: AppConfig): true | string[] =>
  config.corsOrigins.includes('*') ? true : config.corsOrigins;

export const buildApp = async (context: ApplicationContext): Promise<FastifyInstance> => {
  const app = Fastify({
    logger: {
      level: context.config.logLevel,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.body.password',
          'req.body.client_secret',
          'req.body.refresh_token'
        ],
        remove: true
      }
    }
  });

  await app.register(cors, {
    credentials: true,
    origin: resolveOrigins(context.config)
  });

  await app.register(formbody);
  await app.register(helmet, {
    contentSecurityPolicy: false
  });
  await app.register(rateLimit, {
    global: false
  });

  app.addHook('onResponse', async (request, reply) => {
    context.metrics.requestHistogram.observe(
      {
        method: request.method,
        route: request.routeOptions.url ?? 'unmatched',
        status_code: reply.statusCode.toString()
      },
      reply.elapsedTime / 1_000
    );
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof DomainError) {
      reply.status(error.statusCode).send({
        code: error.code,
        detail: error.message,
        requestId: request.id,
        status: error.statusCode,
        title: error.title
      });
      return;
    }

    if (isUniqueViolation(error)) {
      reply.status(409).send({
        code: 'conflict',
        detail: 'A unique constraint was violated.',
        requestId: request.id,
        status: 409,
        title: 'Conflict'
      });
      return;
    }

    request.log.error({ err: error }, 'Unhandled error');
    reply.status(500).send({
      code: 'internal_error',
      detail: 'An unexpected error occurred.',
      requestId: request.id,
      status: 500,
      title: 'Internal Server Error'
    });
  });

  await registerRoutes(app, context);
  return app;
};
