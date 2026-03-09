import { conflict, notFound } from '../domain/errors';
import {
  buildDiscrepancies,
  calculateActualTotals,
  type ReconciliationBatchDetail,
  type ReconciliationPrincipal
} from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface RunReconciliationInput {
  batchId: string;
  principal: ReconciliationPrincipal;
}

export class RunReconciliationUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RunReconciliationInput): Promise<ReconciliationBatchDetail> {
    return this.context.database.withTransaction(async (client) => {
      const batch = await this.context.repositories.reconciliation.findBatchByIdForUpdate(
        input.principal.tenantId,
        input.batchId,
        client
      );

      if (!batch) {
        throw notFound('Reconciliation batch not found.');
      }

      const existingSnapshot = await this.context.repositories.reconciliation.getSnapshotByBatchId(
        batch.id,
        client
      );

      if (existingSnapshot) {
        this.context.metrics.operationCounter.inc({
          operation: 'run_match',
          outcome: 'idempotent'
        });

        return this.context.repositories.reconciliation.getBatchDetail(
          input.principal.tenantId,
          batch.id,
          client
        ) as Promise<ReconciliationBatchDetail>;
      }

      if (batch.status !== 'closed') {
        throw conflict(
          'Only closed reconciliation batches can be matched.',
          'batch_not_matchable'
        );
      }

      const detail = await this.context.repositories.reconciliation.getBatchDetail(
        input.principal.tenantId,
        batch.id,
        client
      );

      if (!detail) {
        throw notFound('Reconciliation batch not found.');
      }

      const discrepancies = buildDiscrepancies(detail.expectedTransactions, detail.settlementEntries);
      const actualTotals = calculateActualTotals(detail.settlementEntries);

      if (discrepancies.length > 0) {
        await this.context.repositories.reconciliation.createDiscrepancies(
          batch.id,
          discrepancies,
          client
        );

        for (const discrepancy of discrepancies) {
          this.context.metrics.discrepancyCounter.inc({
            status: 'open',
            type: discrepancy.type
          });
        }
      }

      await this.context.repositories.reconciliation.createSnapshot(
        {
          actualNetMinor: actualTotals.netMinor,
          actualRefundCount: actualTotals.refundCount,
          actualSaleCount: actualTotals.saleCount,
          batchId: batch.id,
          discrepancyCount: discrepancies.length,
          expectedNetMinor: batch.expectedNetMinor,
          expectedRefundCount: batch.expectedRefundCount,
          expectedSaleCount: batch.expectedSaleCount
        },
        client
      );

      const status = discrepancies.length === 0 ? 'matched' : 'needs_review';

      await this.context.repositories.reconciliation.updateBatch(
        {
          actualGrossMinor: actualTotals.grossMinor,
          actualNetMinor: actualTotals.netMinor,
          actualRefundCount: actualTotals.refundCount,
          actualRefundMinor: actualTotals.refundMinor,
          actualSaleCount: actualTotals.saleCount,
          batchId: batch.id,
          discrepancyCount: discrepancies.length,
          matchedAt: new Date(),
          status
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'reconciliation.batch.matched',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: batch.id,
          aggregateType: 'reconciliation_batch',
          ipAddress: null,
          payload: {
            actualNetMinor: actualTotals.netMinor,
            discrepancyCount: discrepancies.length,
            status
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
            discrepancyCount: discrepancies.length,
            status,
            tenantId: batch.tenantId
          },
          topic: 'reconciliation.batch.matched'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'run_match',
        outcome: status
      });

      return this.context.repositories.reconciliation.getBatchDetail(
        input.principal.tenantId,
        batch.id,
        client
      ) as Promise<ReconciliationBatchDetail>;
    });
  }
}
