import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { GetDeliveriesUseCase } from '../application/get-deliveries-use-case';
import { GetSubscriptionUseCase } from '../application/get-subscription-use-case';
import { IngestEventUseCase } from '../application/ingest-event-use-case';
import { ListSubscriptionsUseCase } from '../application/list-subscriptions-use-case';
import { RegisterSubscriptionUseCase } from '../application/register-subscription-use-case';
import { RetryDeliveryUseCase } from '../application/retry-delivery-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest } from '../domain/errors';
import { createRequireAuth } from './auth-middleware';

const writeRequirements = {
  roles: ['tenant_admin', 'service'],
  scopes: ['notifications:write']
};

const readRequirements = {
  roles: ['tenant_admin', 'store_manager', 'auditor', 'service'],
  scopes: ['notifications:read']
};

const registerSubscriptionSchema = z
  .object({
    callbackUrl: z.string().url(),
    eventPatterns: z.array(z.string().trim().min(1).max(128)).min(1),
    name: z.string().trim().min(3).max(128),
    signingSecret: z.string().min(8).max(512).optional()
  })
  .strict();

const ingestEventSchema = z
  .object({
    eventId: z.string().trim().min(3).max(255),
    eventType: z.string().trim().min(3).max(255),
    occurredAt: z.string().datetime().optional(),
    payload: z.record(z.string(), z.unknown()),
    sourceService: z.string().trim().min(2).max(64),
    subjectId: z.string().trim().min(1).max(255).optional()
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
  const registerSubscription = new RegisterSubscriptionUseCase(context);
  const listSubscriptions = new ListSubscriptionsUseCase(context);
  const getSubscription = new GetSubscriptionUseCase(context);
  const ingestEvent = new IngestEventUseCase(context);
  const getDeliveries = new GetDeliveriesUseCase(context);
  const retryDelivery = new RetryDeliveryUseCase(context);

  app.get('/health/live', async () => ({ service: 'notifications', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'notifications', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'notifications', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post(
    '/api/v1/subscriptions',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(registerSubscriptionSchema, request);
      const subscription = await registerSubscription.execute({
        callbackUrl: input.callbackUrl,
        eventPatterns: input.eventPatterns,
        name: input.name,
        principal: request.principal!,
        signingSecret: input.signingSecret
      });

      reply.status(201);
      return subscription;
    }
  );

  app.get(
    '/api/v1/subscriptions',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => listSubscriptions.execute({ principal: request.principal! })
  );

  app.get(
    '/api/v1/subscriptions/:subscriptionId',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const params = request.params as { subscriptionId: string };
      return getSubscription.execute({
        principal: request.principal!,
        subscriptionId: params.subscriptionId
      });
    }
  );

  app.post(
    '/api/v1/internal/events',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const input = parseBody(ingestEventSchema, request);
      return ingestEvent.execute({
        eventId: input.eventId,
        eventType: input.eventType,
        occurredAt: input.occurredAt ? new Date(input.occurredAt) : undefined,
        payload: input.payload,
        principal: request.principal!,
        sourceService: input.sourceService,
        subjectId: input.subjectId
      });
    }
  );

  app.get(
    '/api/v1/event-receipts/:receiptId/deliveries',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const params = request.params as { receiptId: string };
      return getDeliveries.execute({
        principal: request.principal!,
        receiptId: params.receiptId
      });
    }
  );

  app.post(
    '/api/v1/deliveries/:deliveryId/retry',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { deliveryId: string };
      return retryDelivery.execute({
        deliveryId: params.deliveryId,
        principal: request.principal!
      });
    }
  );
};
