import Fastify from 'fastify';
import cors from '@fastify/cors';
import formbody from '@fastify/formbody';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';

import type { FastifyInstance } from 'fastify';

import type { ApplicationContext } from './application/context';
import { routeCatalog } from './application/route-catalog';
import type { AppConfig } from './config/env';
import { DomainError } from './domain/errors';
import { registerRoutes } from './http/routes';
import { AuditChecksumService } from './infra/audit-checksum-service';
import { PgDatabase } from './infra/database';
import { FetchHttpClient } from './infra/http-client';
import { GatewayMetrics } from './infra/metrics';
import { isUniqueViolation } from './infra/postgres-errors';
import { TokenVerifier } from './infra/token-verifier';
import { PostgresGatewayAuditRepository } from './infra/repositories/postgres-gateway-audit-repository';

export const createApplicationContext = (config: AppConfig): ApplicationContext => {
  const database = new PgDatabase(config);
  const auditChecksumService = new AuditChecksumService();

  return {
    config,
    database,
    httpClient: new FetchHttpClient(config),
    metrics: new GatewayMetrics(),
    repositories: {
      gatewayAudit: new PostgresGatewayAuditRepository(database, auditChecksumService)
    },
    routeCatalog,
    tokenVerifier: new TokenVerifier(config)
  };
};

const resolveOrigins = (config: AppConfig): true | string[] =>
  config.corsOrigins.includes('*') ? true : config.corsOrigins;

export const buildApp = async (context: ApplicationContext): Promise<FastifyInstance> => {
  const app = Fastify({
    logger: {
      level: context.config.logLevel,
      redact: {
        paths: ['req.headers.authorization'],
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
    global: true,
    max: 500,
    timeWindow: '1 minute'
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
