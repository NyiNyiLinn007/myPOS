import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { CreateSessionUseCase } from '../application/create-session-use-case';
import { GetCommandAuditUseCase } from '../application/get-command-audit-use-case';
import { ListDevicesUseCase } from '../application/list-devices-use-case';
import { PairClientUseCase } from '../application/pair-client-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest } from '../domain/errors';
import { createRequireClientToken } from './client-auth-middleware';

const pairClientSchema = z
  .object({
    allowedOrigins: z.array(z.string().url()).optional(),
    clientName: z.string().trim().min(3).max(128),
    pairingCode: z.string().min(8).max(256),
    scopes: z.array(z.string().trim().min(1).max(128)).optional()
  })
  .strict();

const createSessionSchema = z
  .object({
    clientToken: z.string().trim().min(16).max(512)
  })
  .strict();

const parseBody = <T>(schema: z.ZodSchema<T>, request: FastifyRequest): T => {
  try {
    return schema.parse(request.body);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest(error.issues.map((issue) => issue.message).join('; '), 'validation_error');
    }

    throw error;
  }
};

export const registerRoutes = async (
  app: FastifyInstance,
  context: ApplicationContext
): Promise<void> => {
  const pairClient = new PairClientUseCase(context);
  const createSession = new CreateSessionUseCase(context);
  const listDevices = new ListDevicesUseCase(context);
  const getCommandAudit = new GetCommandAuditUseCase(context);

  app.get('/health/live', async () => ({ service: 'edge-connector', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'edge-connector', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'edge-connector', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post('/api/v1/pairings', async (request, reply) => {
    const input = parseBody(pairClientSchema, request);
    const result = await pairClient.execute(input);

    reply.status(201);
    return {
      clientId: result.client.id,
      clientName: result.client.clientName,
      clientToken: result.clientToken,
      scopes: result.client.scopes,
      websocketBaseUrl: result.websocketBaseUrl,
      workstationId: result.client.workstationId
    };
  });

  app.post('/api/v1/sessions', async (request, reply) => {
    const input = parseBody(createSessionSchema, request);
    const result = await createSession.execute(input);

    reply.status(201);
    return {
      clientId: result.clientId,
      expiresAt: result.session.expiresAt.toISOString(),
      sessionId: result.session.id,
      sessionToken: result.sessionToken,
      websocketUrl: result.websocketUrl
    };
  });

  app.get(
    '/api/v1/devices',
    { preHandler: createRequireClientToken(context, 'devices:read') },
    async (request) => ({
      items: await listDevices.execute({
        client: request.edgeClient!
      })
    })
  );

  app.get(
    '/api/v1/command-audit',
    { preHandler: createRequireClientToken(context, 'audit:read') },
    async (request) => {
      const query = request.query as { limit?: string | undefined };
      return {
        items: await getCommandAudit.execute({
          client: request.edgeClient!,
          limit: query.limit ? Number(query.limit) : 25
        })
      };
    }
  );
};
