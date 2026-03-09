import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { CloseBatchUseCase } from '../application/close-batch-use-case';
import { GetBatchUseCase } from '../application/get-batch-use-case';
import { GetReconciliationSummaryUseCase } from '../application/get-reconciliation-summary-use-case';
import { IngestSettlementImportUseCase } from '../application/ingest-settlement-import-use-case';
import { ResolveDiscrepancyUseCase } from '../application/resolve-discrepancy-use-case';
import { RunReconciliationUseCase } from '../application/run-reconciliation-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest } from '../domain/errors';
import { createRequireAuth } from './auth-middleware';

const writeRequirements = {
  roles: ['tenant_admin', 'store_manager', 'service'],
  scopes: ['reconciliation:write']
};

const readRequirements = {
  roles: ['tenant_admin', 'store_manager', 'auditor', 'service'],
  scopes: ['reconciliation:read']
};

const providerSchema = z.enum(['stripe', 'psp-sim']);
const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const expectedTransactionSchema = z
  .object({
    currencyCode: z.string().trim().length(3),
    feeMinor: z.number().int().nonnegative().default(0),
    grossMinor: z.number().int().positive(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    netMinor: z.number().int().positive(),
    orderId: z.string().uuid(),
    paymentId: z.string().uuid(),
    providerPaymentId: z.string().trim().min(3).max(255),
    transactionType: z.enum(['sale', 'refund'])
  })
  .strict();

const closeBatchSchema = z
  .object({
    businessDate: dateStringSchema,
    currencyCode: z.string().trim().length(3),
    expectedTransactions: z.array(expectedTransactionSchema).min(1),
    provider: providerSchema,
    storeId: z.string().uuid()
  })
  .strict();

const settlementEntrySchema = z
  .object({
    currencyCode: z.string().trim().length(3),
    entryType: z.enum(['sale', 'refund', 'chargeback', 'fee_adjustment']),
    externalSettlementId: z.string().trim().min(3).max(255),
    feeMinor: z.number().int().nonnegative().default(0),
    grossMinor: z.number().int().nonnegative(),
    metadata: z.record(z.string(), z.unknown()).optional(),
    netMinor: z.number().int().nonnegative(),
    providerPaymentId: z.string().trim().min(3).max(255).optional(),
    settledAt: z.string().datetime()
  })
  .strict();

const ingestSettlementSchema = z
  .object({
    entries: z.array(settlementEntrySchema).min(1),
    importKey: z.string().trim().min(4).max(128)
  })
  .strict();

const resolveDiscrepancySchema = z
  .object({
    note: z.string().trim().max(512).optional(),
    resolution: z.enum(['resolved', 'ignored'])
  })
  .strict();

const summaryQuerySchema = z
  .object({
    dateFrom: dateStringSchema,
    dateTo: dateStringSchema,
    storeId: z.string().uuid().optional()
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

const parseQuery = <T>(schema: z.ZodSchema<T>, request: FastifyRequest): T => {
  try {
    return schema.parse(request.query);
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
  const closeBatch = new CloseBatchUseCase(context);
  const ingestSettlementImport = new IngestSettlementImportUseCase(context);
  const runReconciliation = new RunReconciliationUseCase(context);
  const resolveDiscrepancy = new ResolveDiscrepancyUseCase(context);
  const getBatch = new GetBatchUseCase(context);
  const getSummary = new GetReconciliationSummaryUseCase(context);

  app.get('/health/live', async () => ({ service: 'reconciliation', status: 'ok' }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return { service: 'reconciliation', status: 'ready' };
    } catch {
      reply.status(503);
      return { service: 'reconciliation', status: 'unavailable' };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post(
    '/api/v1/reconciliation/batches',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const input = parseBody(closeBatchSchema, request);
      const batch = await closeBatch.execute({
        businessDate: input.businessDate,
        currencyCode: input.currencyCode,
        expectedTransactions: input.expectedTransactions.map((transaction) => ({
          currencyCode: transaction.currencyCode,
          feeMinor: transaction.feeMinor ?? 0,
          grossMinor: transaction.grossMinor,
          metadata: transaction.metadata ?? {},
          netMinor: transaction.netMinor,
          orderId: transaction.orderId,
          paymentId: transaction.paymentId,
          providerPaymentId: transaction.providerPaymentId,
          transactionType: transaction.transactionType
        })),
        principal: request.principal!,
        provider: input.provider,
        storeId: input.storeId
      });

      reply.status(201);
      return batch;
    }
  );

  app.post(
    '/api/v1/reconciliation/batches/:batchId/imports',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request, reply) => {
      const params = request.params as { batchId: string };
      const input = parseBody(ingestSettlementSchema, request);
      const result = await ingestSettlementImport.execute({
        batchId: params.batchId,
        entries: input.entries.map((entry) => ({
          currencyCode: entry.currencyCode,
          entryType: entry.entryType,
          externalSettlementId: entry.externalSettlementId,
          feeMinor: entry.feeMinor ?? 0,
          grossMinor: entry.grossMinor,
          metadata: entry.metadata ?? {},
          netMinor: entry.netMinor,
          providerPaymentId: entry.providerPaymentId ?? null,
          settledAt: new Date(entry.settledAt)
        })),
        importKey: input.importKey,
        principal: request.principal!
      });

      reply.status(result.duplicated ? 200 : 201);
      return result;
    }
  );

  app.post(
    '/api/v1/reconciliation/batches/:batchId/match',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { batchId: string };
      return runReconciliation.execute({
        batchId: params.batchId,
        principal: request.principal!
      });
    }
  );

  app.post(
    '/api/v1/reconciliation/batches/:batchId/discrepancies/:discrepancyId/resolve',
    { preHandler: createRequireAuth(context, writeRequirements) },
    async (request) => {
      const params = request.params as { batchId: string; discrepancyId: string };
      const input = parseBody(resolveDiscrepancySchema, request);

      return resolveDiscrepancy.execute({
        batchId: params.batchId,
        discrepancyId: params.discrepancyId,
        note: input.note,
        principal: request.principal!,
        resolution: input.resolution
      });
    }
  );

  app.get(
    '/api/v1/reconciliation/batches/:batchId',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const params = request.params as { batchId: string };

      return getBatch.execute({
        batchId: params.batchId,
        principal: request.principal!
      });
    }
  );

  app.get(
    '/api/v1/reports/reconciliation-summary',
    { preHandler: createRequireAuth(context, readRequirements) },
    async (request) => {
      const query = parseQuery(summaryQuerySchema, request);

      return getSummary.execute({
        dateFrom: query.dateFrom,
        dateTo: query.dateTo,
        principal: request.principal!,
        storeId: query.storeId
      });
    }
  );
};
