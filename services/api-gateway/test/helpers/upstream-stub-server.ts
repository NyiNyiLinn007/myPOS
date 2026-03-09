import Fastify from 'fastify';
import formbody from '@fastify/formbody';

export interface UpstreamRequestRecord {
  body: unknown;
  headers: Record<string, string>;
  method: string;
  url: string;
}

export interface UpstreamStubServer {
  baseUrl: string;
  requests: UpstreamRequestRecord[];
  setHealthStatus: (statusCode: number) => void;
  stop: () => Promise<void>;
}

const flattenHeaders = (headers: Record<string, unknown>): Record<string, string> => {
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

export const startUpstreamStubServer = async (): Promise<UpstreamStubServer> => {
  const app = Fastify({ logger: false });
  const requests: UpstreamRequestRecord[] = [];
  let healthStatusCode = 200;

  await app.register(formbody);

  app.get('/health/ready', async (_request, reply) => {
    reply.status(healthStatusCode);
    return {
      service: 'stub-upstream',
      status: healthStatusCode >= 200 && healthStatusCode < 300 ? 'ready' : 'unavailable'
    };
  });

  app.route({
    method: ['DELETE', 'GET', 'HEAD', 'OPTIONS', 'PATCH', 'POST', 'PUT'],
    url: '/api/v1/*',
    handler: async (request, reply) => {
      const headers = flattenHeaders(request.headers as Record<string, unknown>);
      const record: UpstreamRequestRecord = {
        body: request.body ? structuredClone(request.body) : null,
        headers,
        method: request.method,
        url: request.raw.url ?? request.url
      };

      requests.push(record);
      reply.header('x-upstream-stub', 'true');

      return {
        body: record.body,
        headers: {
          authorization: headers.authorization ?? null,
          contentType: headers['content-type'] ?? null,
          requestId: headers['x-request-id'] ?? null,
          tenantId: headers['x-gateway-tenant-id'] ?? null
        },
        method: record.method,
        url: record.url
      };
    }
  });

  await app.listen({ host: '127.0.0.1', port: 0 });
  const address = app.server.address();

  if (!address || typeof address === 'string') {
    throw new Error('Upstream stub address could not be resolved.');
  }

  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    setHealthStatus: (statusCode: number) => {
      healthStatusCode = statusCode;
    },
    stop: async () => {
      await app.close();
    }
  };
};
