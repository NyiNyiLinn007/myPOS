import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { AuthorizePaymentUseCase } from '../application/authorize-payment-use-case';
import { CapturePaymentUseCase } from '../application/capture-payment-use-case';
import { GetPaymentUseCase } from '../application/get-payment-use-case';
import { HandleWebhookUseCase } from '../application/handle-webhook-use-case';
import { RefundPaymentUseCase } from '../application/refund-payment-use-case';
import { RegisterPaymentTokenUseCase } from '../application/register-payment-token-use-case';
import { VoidPaymentUseCase } from '../application/void-payment-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest } from '../domain/errors';
import { supportedProviderNames } from '../domain/models';
import { createRequireAuth } from './auth-middleware';

const writeRequirements = {
  roles: ['tenant_admin', 'store_manager', 'cashier', 'service'],
  scopes: ['payments:write']
};

const readRequirements = {
  roles: ['tenant_admin', 'store_manager', 'auditor', 'service'],
  scopes: ['payments:read']
};

const providerSchema = z.enum(['stripe', 'psp-sim']);

const registerTokenSchema = z
  .object({
    cardBrand: z.string().trim().max(32).optional(),
    cardLast4: z.string().trim().length(4).optional(),
    customerReference: z.string().trim().max(128).optional(),
    expMonth: z.number().int().min(1).max(12).optional(),
    expYear: z.number().int().min(2000).max(3000).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    provider: providerSchema,
    providerToken: z.string().trim().min(3).max(255)
  })
  .strict();

const authorizeSchema = z
  .object({
    amountMinor: z.number().int().positive(),
    captureMode: z.enum(['manual', 'automatic']).default('manual'),
    currencyCode: z.string().trim().length(3),
    idempotencyKey: z.string().trim().min(4).max(128),
    metadata: z.record(z.string(), z.unknown()).optional(),
    orderId: z.string().uuid(),
    paymentTokenId: z.string().uuid(),
    provider: providerSchema,
    storeId: z.string().uuid()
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
  const registerToken = new RegisterPaymentTokenUseCase(context);
  const authorizePayment = new AuthorizePaymentUseCase(context);
  const capturePayment = new CapturePaymentUseCase(context);
  const refundPayment = new RefundPaymentUseCase(context);
  const voidPayment = new VoidPaymentUseCase(context);
  const getPayment = new GetPaymentUseCase(context);
  const handleWebhook = new HandleWebhookUseCase(context);

  app.get('/health/live', async () => ({ service: 'payments', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'payments', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'payments', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post(
    '/api/v1/payment-tokens',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(registerTokenSchema, request);
      const token = await registerToken.execute({
        cardBrand: input.cardBrand,
        cardLast4: input.cardLast4,
        customerReference: input.customerReference,
        expMonth: input.expMonth,
        expYear: input.expYear,
        metadata: input.metadata,
        principal: request.principal!,
        provider: input.provider,
        providerToken: input.providerToken
      });

      reply.status(201);
      return token;
    }
  );

  app.post(
    '/api/v1/payments/authorizations',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(authorizeSchema, request);
      const payment = await authorizePayment.execute({
        amountMinor: input.amountMinor,
        captureMode: input.captureMode ?? 'manual',
        currencyCode: input.currencyCode,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        orderId: input.orderId,
        paymentTokenId: input.paymentTokenId,
        principal: request.principal!,
        provider: input.provider,
        storeId: input.storeId
      });

      reply.status(201);
      return payment;
    }
  );

  app.post(
    '/api/v1/payments/:paymentId/capture',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { paymentId: string };
      const input = parseBody(captureSchema, request);

      return capturePayment.execute({
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        paymentId: params.paymentId,
        principal: request.principal!
      });
    }
  );

  app.post(
    '/api/v1/payments/:paymentId/refunds',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { paymentId: string };
      const input = parseBody(refundSchema, request);

      return refundPayment.execute({
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        paymentId: params.paymentId,
        principal: request.principal!,
        reason: input.reason
      });
    }
  );

  app.post(
    '/api/v1/payments/:paymentId/void',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { paymentId: string };
      const input = parseBody(voidSchema, request);

      return voidPayment.execute({
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        paymentId: params.paymentId,
        principal: request.principal!,
        reason: input.reason
      });
    }
  );

  app.get(
    '/api/v1/payments/:paymentId',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const params = request.params as { paymentId: string };

      return getPayment.execute({
        paymentId: params.paymentId,
        principal: request.principal!
      });
    }
  );

  app.post('/api/v1/payments/webhooks/:provider', async (request, reply) => {
    const params = request.params as { provider: string };
    const payload =
      typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {});
    const result = await handleWebhook.execute({
      headers: request.headers as Record<string, string | string[] | undefined>,
      payload,
      provider: params.provider
    });

    reply.status(202);
    return result;
  });
};
