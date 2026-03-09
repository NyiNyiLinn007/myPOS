import { notFound } from '../domain/errors';
import type {
  DiscrepancyStatus,
  ReconciliationBatchDetail,
  ReconciliationPrincipal
} from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface ResolveDiscrepancyInput {
  batchId: string;
  discrepancyId: string;
  resolution: Extract<DiscrepancyStatus, 'resolved' | 'ignored'>;
  note?: string | undefined;
  principal: ReconciliationPrincipal;
}

export class ResolveDiscrepancyUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ResolveDiscrepancyInput): Promise<ReconciliationBatchDetail> {
    return this.context.database.withTransaction(async (client) => {
      const batch = await this.context.repositories.reconciliation.findBatchByIdForUpdate(
        input.principal.tenantId,
        input.batchId,
        client
      );

      if (!batch) {
        throw notFound('Reconciliation batch not found.');
      }

      const discrepancy =
        await this.context.repositories.reconciliation.findDiscrepancyByIdForUpdate(
          input.principal.tenantId,
          batch.id,
          input.discrepancyId,
          client
        );

      if (!discrepancy) {
        throw notFound('Reconciliation discrepancy not found.');
      }

      if (discrepancy.status === 'open') {
        await this.context.repositories.reconciliation.updateDiscrepancyResolution(
          {
            discrepancyId: discrepancy.id,
            resolutionNote: input.note ?? null,
            resolvedAt: new Date(),
            resolvedBy: input.principal.sub,
            status: input.resolution
          },
          client
        );

        this.context.metrics.discrepancyCounter.inc({
          status: input.resolution,
          type: discrepancy.type
        });

        await this.context.repositories.auditLogs.append(
          {
            action: 'reconciliation.discrepancy.resolved',
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            aggregateId: discrepancy.id,
            aggregateType: 'reconciliation_discrepancy',
            ipAddress: null,
            payload: {
              batchId: batch.id,
              resolution: input.resolution
            },
            tenantId: batch.tenantId,
            userAgent: null
          },
          client
        );

        await this.context.repositories.outbox.enqueue(
          {
            eventKey: discrepancy.id,
            payload: {
              batchId: batch.id,
              discrepancyId: discrepancy.id,
              resolution: input.resolution,
              tenantId: batch.tenantId
            },
            topic: 'reconciliation.discrepancy.resolved'
          },
          client
        );
      }

      const openCount = await this.context.repositories.reconciliation.countOpenDiscrepancies(
        batch.id,
        client
      );

      await this.context.repositories.reconciliation.updateBatch(
        {
          batchId: batch.id,
          discrepancyCount: openCount,
          status: openCount === 0 ? 'matched' : 'needs_review'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'resolve_discrepancy',
        outcome: discrepancy.status === 'open' ? input.resolution : 'idempotent'
      });

      return this.context.repositories.reconciliation.getBatchDetail(
        input.principal.tenantId,
        batch.id,
        client
      ) as Promise<ReconciliationBatchDetail>;
    });
  }
}
