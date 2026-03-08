import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { AdjustInventoryUseCase } from '../application/adjust-inventory-use-case';
import { CommitReservationUseCase } from '../application/commit-reservation-use-case';
import { CreateProductUseCase } from '../application/create-product-use-case';
import { CreateStoreUseCase } from '../application/create-store-use-case';
import { CreateTaxRateUseCase } from '../application/create-tax-rate-use-case';
import { GetAvailabilityUseCase } from '../application/get-availability-use-case';
import { GetProductUseCase } from '../application/get-product-use-case';
import { ReleaseReservationUseCase } from '../application/release-reservation-use-case';
import { ReserveInventoryUseCase } from '../application/reserve-inventory-use-case';
import { SearchProductsUseCase } from '../application/search-products-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest } from '../domain/errors';
import { createRequireAuth } from './auth-middleware';

const writeRequirements = {
  roles: ['tenant_admin', 'store_manager', 'service'],
  scopes: ['catalog:write']
};

const inventoryWriteRequirements = {
  roles: ['tenant_admin', 'store_manager', 'service'],
  scopes: ['inventory:write']
};

const readRequirements = {
  roles: ['tenant_admin', 'store_manager', 'cashier', 'auditor', 'service'],
  scopes: ['catalog:read']
};

const inventoryReadRequirements = {
  roles: ['tenant_admin', 'store_manager', 'cashier', 'auditor', 'service'],
  scopes: ['inventory:read']
};

const createStoreSchema = z.object({
  code: z.string().trim().min(2).max(32),
  name: z.string().trim().min(1).max(128)
});

const createTaxRateSchema = z.object({
  code: z.string().trim().min(2).max(32),
  inclusive: z.boolean().default(false),
  jurisdiction: z.string().trim().max(128).optional(),
  name: z.string().trim().min(1).max(128),
  rateBps: z.number().int().min(0).max(100_000)
});

const createProductSchema = z.object({
  barcode: z.string().trim().min(4).max(64).optional(),
  description: z.string().trim().max(1_024).optional(),
  initialStock: z
    .object({
      quantity: z.number(),
      storeId: z.string().uuid()
    })
    .optional(),
  name: z.string().trim().min(1).max(256),
  prices: z
    .array(
      z.object({
        amountMinor: z.number().int().min(0),
        currencyCode: z.string().trim().length(3),
        storeId: z.string().uuid().optional()
      })
    )
    .min(1),
  sku: z.string().trim().min(2).max(64),
  taxRateId: z.string().uuid(),
  unitOfMeasure: z.string().trim().min(1).max(32)
});

const adjustInventorySchema = z.object({
  productId: z.string().uuid(),
  quantityDelta: z.number(),
  reason: z.string().trim().min(1).max(128),
  referenceId: z.string().trim().max(128).optional(),
  referenceType: z.string().trim().max(64).optional(),
  storeId: z.string().uuid()
});

const reserveInventorySchema = z.object({
  productId: z.string().uuid(),
  quantity: z.number().positive(),
  referenceId: z.string().trim().max(128).optional(),
  referenceType: z.string().trim().max(64).optional(),
  reservationKey: z.string().trim().min(4).max(128),
  storeId: z.string().uuid()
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
  const createStore = new CreateStoreUseCase(context);
  const createTaxRate = new CreateTaxRateUseCase(context);
  const createProduct = new CreateProductUseCase(context);
  const searchProducts = new SearchProductsUseCase(context);
  const getProduct = new GetProductUseCase(context);
  const getAvailability = new GetAvailabilityUseCase(context);
  const adjustInventory = new AdjustInventoryUseCase(context);
  const reserveInventory = new ReserveInventoryUseCase(context);
  const releaseReservation = new ReleaseReservationUseCase(context);
  const commitReservation = new CommitReservationUseCase(context);

  app.get('/health/live', async () => ({ service: 'catalog', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'catalog', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'catalog', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post(
    '/api/v1/catalog/stores',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(createStoreSchema, request);
      const store = await createStore.execute({
        ...input,
        principal: request.principal!
      });
      reply.status(201);
      return store;
    }
  );

  app.post(
    '/api/v1/catalog/tax-rates',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(createTaxRateSchema, request);
      const taxRate = await createTaxRate.execute({
        code: input.code,
        inclusive: input.inclusive ?? false,
        jurisdiction: input.jurisdiction ?? null,
        name: input.name,
        principal: request.principal!,
        rateBps: input.rateBps
      });
      reply.status(201);
      return taxRate;
    }
  );

  app.post(
    '/api/v1/catalog/products',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(createProductSchema, request);
      const product = await createProduct.execute({
        ...input,
        principal: request.principal!
      });
      reply.status(201);
      return product;
    }
  );

  app.get(
    '/api/v1/catalog/products/search',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const query = request.query as {
        q?: string;
        barcode?: string;
        storeId?: string;
        currencyCode?: string;
      };

      return searchProducts.execute({
        barcode: query.barcode,
        currencyCode: query.currencyCode,
        principal: request.principal!,
        q: query.q,
        storeId: query.storeId
      });
    }
  );

  app.get(
    '/api/v1/catalog/products/:productId',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const params = request.params as { productId: string };
      const query = request.query as { storeId?: string; currencyCode?: string };
      return getProduct.execute({
        currencyCode: query.currencyCode,
        principal: request.principal!,
        productId: params.productId,
        storeId: query.storeId
      });
    }
  );

  app.get(
    '/api/v1/inventory/products/:productId/availability',
    { preHandler: createRequireAuth(context, inventoryReadRequirements) },
    async (request) => {
      const params = request.params as { productId: string };
      const query = request.query as { storeId: string };

      if (!query.storeId) {
        throw badRequest('storeId is required.', 'missing_store_id');
      }

      return getAvailability.execute({
        principal: request.principal!,
        productId: params.productId,
        storeId: query.storeId
      });
    }
  );

  app.post(
    '/api/v1/inventory/adjustments',
    { preHandler: createRequireAuth(context, inventoryWriteRequirements) },
    async (request) => {
      const input = parseBody(adjustInventorySchema, request);
      return adjustInventory.execute({
        ...input,
        principal: request.principal!
      });
    }
  );

  app.post(
    '/api/v1/inventory/reservations',
    { preHandler: createRequireAuth(context, inventoryWriteRequirements) },
    async (request) => {
      const input = parseBody(reserveInventorySchema, request);
      return reserveInventory.execute({
        ...input,
        principal: request.principal!
      });
    }
  );

  app.post(
    '/api/v1/inventory/reservations/:reservationKey/release',
    { preHandler: createRequireAuth(context, inventoryWriteRequirements) },
    async (request) => {
      const params = request.params as { reservationKey: string };
      return releaseReservation.execute({
        principal: request.principal!,
        reservationKey: params.reservationKey
      });
    }
  );

  app.post(
    '/api/v1/inventory/reservations/:reservationKey/commit',
    { preHandler: createRequireAuth(context, inventoryWriteRequirements) },
    async (request) => {
      const params = request.params as { reservationKey: string };
      return commitReservation.execute({
        principal: request.principal!,
        reservationKey: params.reservationKey
      });
    }
  );
};
