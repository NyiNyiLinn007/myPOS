import { badRequest, conflict, notFound } from '../domain/errors';
import {
  normalizeCurrencyCode,
  type ReconciliationBatchStatus,
  type ReconciliationPrincipal,
  type SettlementEntryDraft
} from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface IngestSettlementImportInput {
  batchId: string;
  importKey: string;
  entries: SettlementEntryDraft[];
  principal: ReconciliationPrincipal;
}

export interface IngestSettlementImportResult {
  batchId: string;
  duplicated: boolean;
  importedCount: number;
  status: ReconciliationBatchStatus;
}

export class IngestSettlementImportUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: IngestSettlementImportInput): Promise<IngestSettlementImportResult> {
    if (input.entries.length === 0) {
      throw badRequest('At least one settlement entry is required.', 'empty_settlement_entries');
    }

    return this.context.database.withTransaction(async (client) => {
      const batch = await this.context.repositories.reconciliation.findBatchByIdForUpdate(
        input.principal.tenantId,
        input.batchId,
        client
      );

      if (!batch) {
        throw notFound('Reconciliation batch not found.');
      }

      const existingImport = await this.context.repositories.reconciliation.findSettlementImport(
        batch.id,
        input.importKey,
        client
      );

      if (existingImport) {
        this.context.metrics.operationCounter.inc({
          operation: 'import_settlement',
          outcome: 'idempotent'
        });

        return {
          batchId: batch.id,
          duplicated: true,
          importedCount: existingImport.entryCount,
          status: batch.status
        };
      }

      if (batch.status !== 'closed') {
        throw conflict(
          'Settlement imports can only be added while the batch is closed.',
          'batch_not_importable'
        );
      }

      for (const entry of input.entries) {
        if (normalizeCurrencyCode(entry.currencyCode) !== batch.currencyCode) {
          throw badRequest(
            'Settlement entries must use the same currency as the batch.',
            'currency_mismatch'
          );
        }

        if (
          (entry.entryType === 'sale' || entry.entryType === 'refund' || entry.entryType === 'chargeback') &&
          !entry.providerPaymentId
        ) {
          throw badRequest(
            'providerPaymentId is required for sale, refund, and chargeback settlement entries.',
            'provider_payment_id_required'
          );
        }
      }

      const settlementImport = await this.context.repositories.reconciliation.createSettlementImport(
        {
          batchId: batch.id,
          createdBy: input.principal.sub,
          entryCount: input.entries.length,
          importKey: input.importKey
        },
        client
      );

      await this.context.repositories.reconciliation.appendSettlementEntries(
        batch.id,
        settlementImport.id,
        input.entries.map((entry) => ({
          currencyCode: batch.currencyCode,
          entryType: entry.entryType,
          externalSettlementId: entry.externalSettlementId,
          feeMinor: entry.feeMinor,
          grossMinor: entry.grossMinor,
          metadata: entry.metadata,
          netMinor: entry.netMinor,
          providerPaymentId: entry.providerPaymentId,
          settledAt: entry.settledAt
        })),
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'reconciliation.settlement_imported',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: batch.id,
          aggregateType: 'reconciliation_batch',
          ipAddress: null,
          payload: {
            entryCount: input.entries.length,
            importKey: input.importKey
          },
          tenantId: batch.tenantId,
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: settlementImport.id,
          payload: {
            batchId: batch.id,
            entryCount: input.entries.length,
            importId: settlementImport.id,
            importKey: settlementImport.importKey,
            tenantId: batch.tenantId
          },
          topic: 'reconciliation.settlement.imported'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'import_settlement',
        outcome: 'success'
      });

      return {
        batchId: batch.id,
        duplicated: false,
        importedCount: input.entries.length,
        status: batch.status
      };
    });
  }
}
