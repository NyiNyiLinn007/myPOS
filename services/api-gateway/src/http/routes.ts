import type { FastifyInstance, FastifyRequest } from 'fastify';

import { GetUpstreamHealthUseCase } from '../application/get-upstream-health-use-case';
import { ListRoutesUseCase } from '../application/list-routes-use-case';
import { ProxyRequestUseCase } from '../application/proxy-request-use-case';
import type { ApplicationContext } from '../application/context';
import { attachPrincipal, createRequireGatewayAuth } from './auth-middleware';

const gatewayReadRequirements = {
  roles: ['tenant_admin', 'service', 'platform_admin'],
  scopes: ['gateway:read']
};

export const registerRoutes = async (
  app: FastifyInstance,
  context: ApplicationContext
): Promise<void> => {
  const listRoutes = new ListRoutesUseCase(context);
  const getUpstreamHealth = new GetUpstreamHealthUseCase(context);
  const proxyRequest = new ProxyRequestUseCase(context);

  app.get('/health/live', async () => ({ service: 'api-gateway', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'api-gateway', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'api-gateway', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.get(
    '/api/v1/gateway/routes',
    { preHandler: createRequireGatewayAuth(context, gatewayReadRequirements) },
    async () => ({
      items: await listRoutes.execute()
    })
  );

  app.get(
    '/api/v1/gateway/upstreams',
    { preHandler: createRequireGatewayAuth(context, gatewayReadRequirements) },
    async () => ({
      items: await getUpstreamHealth.execute()
    })
  );

  app.route({
    method: ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'],
    preHandler: attachPrincipal(context),
    url: '/api/v1/*',
    handler: async (request, reply) => {
      const result = await proxyRequest.execute({
        body: request.body as Buffer | Record<string, unknown> | string | undefined,
        headers: flattenHeaders(request.headers),
        method: request.method,
        principal: request.principal ?? null,
        requestId: request.id,
        url: request.raw.url ?? request.url
      });

      reply.status(result.service.statusCode);

      for (const [key, value] of Object.entries(result.service.headers)) {
        reply.header(key, value);
      }

      return reply.send(result.service.body);
    }
  });
};

const flattenHeaders = (headers: FastifyRequest['headers']): Record<string, string> => {
  const flattened: Record<string, string> = {};

  for (const [key, value] of Object.entries(headers)) {
    if (typeof value === 'string') {
      flattened[key] = value;
      continue;
    }

    if (Array.isArray(value)) {
      flattened[key] = value.join(', ');
    }
  }

  return flattened;
};
