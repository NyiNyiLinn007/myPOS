import { badRequest } from '../domain/errors';
import {
  calculateExpectedTotals,
  findDuplicateExpectedTransactionKeys,
  normalizeCurrencyCode,
  type ExpectedTransactionDraft,
  type ReconciliationBatchDetail,
  type ReconciliationPrincipal,
  type SettlementProviderName
} from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface CloseBatchInput {
  storeId: string;
  businessDate: string;
  provider: SettlementProviderName;
  currencyCode: string;
  expectedTransactions: ExpectedTransactionDraft[];
  principal: ReconciliationPrincipal;
}

export class CloseBatchUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CloseBatchInput): Promise<ReconciliationBatchDetail> {
    if (input.expectedTransactions.length === 0) {
      throw badRequest('At least one expected transaction is required.', 'empty_expected_transactions');
    }

    const duplicates = findDuplicateExpectedTransactionKeys(input.expectedTransactions);

    if (duplicates.length > 0) {
      throw badRequest(
        `Duplicate expected transactions were provided: ${duplicates.join(', ')}.`,
        'duplicate_expected_transactions'
      );
    }

    const normalizedCurrencyCode = normalizeCurrencyCode(input.currencyCode);

    for (const transaction of input.expectedTransactions) {
      if (normalizeCurrencyCode(transaction.currencyCode) !== normalizedCurrencyCode) {
        throw badRequest(
          'All expected transactions must use the batch currency code.',
          'currency_mismatch'
        );
      }
    }

    return this.context.database.withTransaction(async (client) => {
      const existing = await this.context.repositories.reconciliation.findBatchByStoreDateProvider(
        input.principal.tenantId,
        input.storeId,
        input.businessDate,
        input.provider,
        client
      );

      if (existing) {
        this.context.metrics.operationCounter.inc({
          operation: 'close_batch',
          outcome: 'idempotent'
        });

        return this.context.repositories.reconciliation.getBatchDetail(
          input.principal.tenantId,
          existing.id,
          client
        ) as Promise<ReconciliationBatchDetail>;
      }

      const totals = calculateExpectedTotals(input.expectedTransactions);
      const batch = await this.context.repositories.reconciliation.createBatch(
        {
          businessDate: input.businessDate,
          closedBy: input.principal.sub,
          currencyCode: normalizedCurrencyCode,
          discrepancyCount: 0,
          expectedGrossMinor: totals.grossMinor,
          expectedNetMinor: totals.netMinor,
          expectedRefundCount: totals.refundCount,
          expectedRefundMinor: totals.refundMinor,
          expectedSaleCount: totals.saleCount,
          provider: input.provider,
          status: 'closed',
          storeId: input.storeId,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.reconciliation.appendExpectedTransactions(
        batch.id,
        input.expectedTransactions.map((transaction) => ({
          currencyCode: normalizedCurrencyCode,
          feeMinor: transaction.feeMinor,
          grossMinor: transaction.grossMinor,
          metadata: transaction.metadata,
          netMinor: transaction.netMinor,
          orderId: transaction.orderId,
          paymentId: transaction.paymentId,
          providerPaymentId: transaction.providerPaymentId,
          transactionType: transaction.transactionType
        })),
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'reconciliation.batch.closed',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: batch.id,
          aggregateType: 'reconciliation_batch',
          ipAddress: null,
          payload: {
            businessDate: batch.businessDate,
            expectedTransactionCount: input.expectedTransactions.length,
            provider: batch.provider,
            storeId: batch.storeId
          },
          tenantId: batch.tenantId,
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: batch.id,
          payload: {
            batchId: batch.id,
            businessDate: batch.businessDate,
            provider: batch.provider,
            status: batch.status,
            storeId: batch.storeId,
            tenantId: batch.tenantId
          },
          topic: 'reconciliation.batch.closed'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'close_batch',
        outcome: 'success'
      });

      return this.context.repositories.reconciliation.getBatchDetail(
        input.principal.tenantId,
        batch.id,
        client
      ) as Promise<ReconciliationBatchDetail>;
    });
  }
}
