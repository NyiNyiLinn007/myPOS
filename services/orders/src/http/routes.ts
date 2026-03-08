import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { AuthorizePaymentUseCase } from '../application/authorize-payment-use-case';
import { CancelOrderUseCase } from '../application/cancel-order-use-case';
import { CapturePaymentUseCase } from '../application/capture-payment-use-case';
import { CreateOrderUseCase } from '../application/create-order-use-case';
import { GetOrderUseCase } from '../application/get-order-use-case';
import { RefundPaymentUseCase } from '../application/refund-payment-use-case';
import { ReplaceOrderLinesUseCase } from '../application/replace-order-lines-use-case';
import { SubmitOrderUseCase } from '../application/submit-order-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest } from '../domain/errors';
import { createRequireAuth } from './auth-middleware';

const writeRequirements = {
  roles: ['tenant_admin', 'store_manager', 'cashier', 'service'],
  scopes: ['orders:write']
};

const readRequirements = {
  roles: ['tenant_admin', 'store_manager', 'cashier', 'auditor', 'service'],
  scopes: ['orders:read']
};

const paymentRequirements = {
  roles: ['tenant_admin', 'store_manager', 'service'],
  scopes: ['payments:write']
};

const createOrderSchema = z.object({
  currencyCode: z.string().trim().length(3),
  note: z.string().trim().max(512).optional(),
  storeId: z.string().uuid()
});

const replaceLinesSchema = z.object({
  lines: z
    .array(
      z.object({
        metadata: z.record(z.string(), z.unknown()).optional(),
        productId: z.string().uuid(),
        productName: z.string().trim().min(1).max(256),
        quantity: z.number().positive(),
        sku: z.string().trim().min(1).max(64),
        taxRateBps: z.number().int().min(0).max(100_000),
        unitPriceMinor: z.number().int().min(0)
      })
    )
    .min(1)
});

const paymentRequestSchema = z.object({
  amountMinor: z.number().int().positive(),
  idempotencyKey: z.string().trim().min(4).max(128),
  metadata: z.record(z.string(), z.unknown()).optional(),
  provider: z.string().trim().min(1).max(64),
  providerPaymentId: z.string().trim().min(1).max(128),
  reason: z.string().trim().max(256).optional()
});

const cancelOrderSchema = z.object({
  reason: z.string().trim().max(256).optional()
});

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
  const createOrder = new CreateOrderUseCase(context);
  const replaceOrderLines = new ReplaceOrderLinesUseCase(context);
  const submitOrder = new SubmitOrderUseCase(context);
  const getOrder = new GetOrderUseCase(context);
  const authorizePayment = new AuthorizePaymentUseCase(context);
  const capturePayment = new CapturePaymentUseCase(context);
  const refundPayment = new RefundPaymentUseCase(context);
  const cancelOrder = new CancelOrderUseCase(context);

  app.get('/health/live', async () => ({ service: 'orders', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'orders', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'orders', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post(
    '/api/v1/orders',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(createOrderSchema, request);
      const order = await createOrder.execute({
        currencyCode: input.currencyCode,
        note: input.note,
        principal: request.principal!,
        storeId: input.storeId
      });

      reply.status(201);
      return order;
    }
  );

  app.put(
    '/api/v1/orders/:orderId/lines',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { orderId: string };
      const input = parseBody(replaceLinesSchema, request);

      return replaceOrderLines.execute({
        lines: input.lines,
        orderId: params.orderId,
        principal: request.principal!
      });
    }
  );

  app.post(
    '/api/v1/orders/:orderId/submit',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { orderId: string };

      return submitOrder.execute({
        orderId: params.orderId,
        principal: request.principal!
      });
    }
  );

  app.get(
    '/api/v1/orders/:orderId',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const params = request.params as { orderId: string };

      return getOrder.execute({
        orderId: params.orderId,
        principal: request.principal!
      });
    }
  );

  app.post(
    '/api/v1/orders/:orderId/payments/authorize',
    { preHandler: createRequireAuth(context, paymentRequirements) },
    async (request) => {
      const params = request.params as { orderId: string };
      const input = parseBody(paymentRequestSchema, request);

      return authorizePayment.execute({
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        orderId: params.orderId,
        principal: request.principal!,
        provider: input.provider,
        providerPaymentId: input.providerPaymentId
      });
    }
  );

  app.post(
    '/api/v1/orders/:orderId/payments/capture',
    { preHandler: createRequireAuth(context, paymentRequirements) },
    async (request) => {
      const params = request.params as { orderId: string };
      const input = parseBody(paymentRequestSchema, request);

      return capturePayment.execute({
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        orderId: params.orderId,
        principal: request.principal!,
        provider: input.provider,
        providerPaymentId: input.providerPaymentId
      });
    }
  );

  app.post(
    '/api/v1/orders/:orderId/payments/refund',
    { preHandler: createRequireAuth(context, paymentRequirements) },
    async (request) => {
      const params = request.params as { orderId: string };
      const input = parseBody(paymentRequestSchema, request);

      return refundPayment.execute({
        amountMinor: input.amountMinor,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata,
        orderId: params.orderId,
        principal: request.principal!,
        provider: input.provider,
        providerPaymentId: input.providerPaymentId,
        reason: input.reason
      });
    }
  );

  app.post(
    '/api/v1/orders/:orderId/cancel',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { orderId: string };
      const input = request.body ? parseBody(cancelOrderSchema, request) : {};

      return cancelOrder.execute({
        orderId: params.orderId,
        principal: request.principal!,
        reason: input.reason
      });
    }
  );
};
