import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { AuthorizePaymentUseCase } from '../application/authorize-payment-use-case';
import { CapturePaymentUseCase } from '../application/capture-payment-use-case';
import { DispatchWebhookUseCase } from '../application/dispatch-webhook-use-case';
import { GetPaymentUseCase } from '../application/get-payment-use-case';
import { RefundPaymentUseCase } from '../application/refund-payment-use-case';
import { VoidPaymentUseCase } from '../application/void-payment-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest } from '../domain/errors';
import { createRequireApiKey } from './api-key-middleware';

const authorizeSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    captureMode: z.enum(['manual', 'automatic']),
    currencyCode: z.string().trim().length(3),
    idempotencyKey: z.string().trim().min(4).max(128),
    metadata: z.record(z.string(), z.unknown()).optional(),
    orderId: z.string().uuid(),
    paymentToken: z.string().trim().min(3).max(255)
  })
  .strict();

const captureSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    idempotencyKey: z.string().trim().min(4).max(128),
    metadata: z.record(z.string(), z.unknown()).optional()
  })
  .strict();

const refundSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    idempotencyKey: z.string().trim().min(4).max(128),
    metadata: z.record(z.string(), z.unknown()).optional(),
    reason: z.string().trim().max(256).optional()
  })
  .strict();

const voidSchema = z
  .object({
    idempotencyKey: z.string().trim().min(4).max(128),
    metadata: z.record(z.string(), z.unknown()).optional(),
    reason: z.string().trim().max(256).optional()
  })
  .strict();

const dispatchWebhookSchema = z
  .object({
    amountMinor: z.number().int().min(0).optional(),
    callbackUrl: z.string().url().optional(),
    deliveryId: z.string().trim().min(4).max(128).optional(),
    outcome: z.enum(['won', 'lost']).optional(),
    totalRefundedMinor: z.number().int().min(0).optional(),
    type: z.enum([
      'payment.captured',
      'payment.refunded',
      'payment.voided',
      'chargeback.created',
      'chargeback.closed'
    ])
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

const actorIdFromRequest = (request: FastifyRequest): string =>
  typeof request.headers['x-caller-id'] === 'string'
    ? request.headers['x-caller-id']
    : 'payments-service';

export const registerRoutes = async (
  app: FastifyInstance,
  context: ApplicationContext
): Promise<void> => {
  const requireApiKey = createRequireApiKey(context);
  const authorizePayment = new AuthorizePaymentUseCase(context);
  const capturePayment = new CapturePaymentUseCase(context);
  const refundPayment = new RefundPaymentUseCase(context);
  const voidPayment = new VoidPaymentUseCase(context);
  const getPayment = new GetPaymentUseCase(context);
  const dispatchWebhook = new DispatchWebhookUseCase(context);

  app.get('/health/live', async () => ({ service: 'psp-simulator', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'psp-simulator', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'psp-simulator', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post('/api/v1/payments/authorize', { preHandler: requireApiKey }, async (request) => {
    const input = parseBody(authorizeSchema, request);
    return authorizePayment.execute({
      actorId: actorIdFromRequest(request),
      amountMinor: input.amountMinor,
      captureMode: input.captureMode,
      currencyCode: input.currencyCode,
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata,
      orderId: input.orderId,
      paymentToken: input.paymentToken
    });
  });

  app.post(
    '/api/v1/payments/:providerPaymentId/capture',
    { preHandler: requireApiKey },
    async (request) => {
      const params = request.params as { providerPaymentId: string };
      const input = parseBody(captureSchema, request);
      return capturePayment.execute({
        actorId: actorIdFromRequest(request),
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        providerPaymentId: params.providerPaymentId
      });
    }
  );

  app.post(
    '/api/v1/payments/:providerPaymentId/refunds',
    { preHandler: requireApiKey },
    async (request) => {
      const params = request.params as { providerPaymentId: string };
      const input = parseBody(refundSchema, request);
      return refundPayment.execute({
        actorId: actorIdFromRequest(request),
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        providerPaymentId: params.providerPaymentId,
        reason: input.reason
      });
    }
  );

  app.post(
    '/api/v1/payments/:providerPaymentId/void',
    { preHandler: requireApiKey },
    async (request) => {
      const params = request.params as { providerPaymentId: string };
      const input = parseBody(voidSchema, request);
      return voidPayment.execute({
        actorId: actorIdFromRequest(request),
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        providerPaymentId: params.providerPaymentId,
        reason: input.reason
      });
    }
  );

  app.get(
    '/api/v1/payments/:providerPaymentId',
    { preHandler: requireApiKey },
    async (request) => {
      const params = request.params as { providerPaymentId: string };
      return getPayment.execute({
        providerPaymentId: params.providerPaymentId
      });
    }
  );

  app.post(
    '/api/v1/payments/:providerPaymentId/webhooks',
    { preHandler: requireApiKey },
    async (request, reply) => {
      const params = request.params as { providerPaymentId: string };
      const input = parseBody(dispatchWebhookSchema, request);
      const result = await dispatchWebhook.execute({
        actorId: actorIdFromRequest(request),
        amountMinor: input.amountMinor,
        callbackUrl: input.callbackUrl,
        deliveryId: input.deliveryId,
        outcome: input.outcome,
        providerPaymentId: params.providerPaymentId,
        totalRefundedMinor: input.totalRefundedMinor,
        webhookType: input.type
      });

      reply.status(202);
      return result;
    }
  );
};
