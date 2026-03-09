import { randomUUID } from 'crypto';

import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../src/application/context';
import type {
  AuditLogInput,
  BatchSummaryItem,
  ExpectedTransactionRecord,
  ReconciliationBatchDetail,
  ReconciliationBatchRecord,
  ReconciliationDiscrepancyRecord,
  ReconciliationSnapshotRecord,
  SettlementEntryRecord,
  SettlementImportRecord
} from '../../src/domain/models';
import { PgDatabase } from '../../src/infra/database';
import { ReconciliationMetrics } from '../../src/infra/metrics';
import type {
  AuditLogRepository,
  CreateBatchInput,
  CreateExpectedTransactionInput,
  CreateSettlementEntryInput,
  CreateSettlementImportInput,
  CreateSnapshotInput,
  OutboxRepository,
  ReconciliationRepository,
  SummaryFilter,
  UpdateBatchInput,
  UpdateDiscrepancyResolutionInput
} from '../../src/infra/repositories/contracts';
import { TokenVerifier } from '../../src/infra/token-verifier';

import { createTestConfig } from './base-config';

export class FakeDatabase {
  public async query(): Promise<never> {
    throw new Error('query() is not implemented in unit tests');
  }

  public async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return work({} as PoolClient);
  }

  public async close(): Promise<void> {
    return Promise.resolve();
  }
}

export class InMemoryReconciliationRepository implements ReconciliationRepository {
  public readonly batches = new Map<string, ReconciliationBatchRecord>();
  public readonly expectedTransactions = new Map<string, ExpectedTransactionRecord[]>();
  public readonly imports = new Map<string, SettlementImportRecord[]>();
  public readonly entries = new Map<string, SettlementEntryRecord[]>();
  public readonly discrepancies = new Map<string, ReconciliationDiscrepancyRecord[]>();
  public readonly snapshots = new Map<string, ReconciliationSnapshotRecord>();

  public async findBatchByStoreDateProvider(
    tenantId: string,
    storeId: string,
    businessDate: string,
    provider: ReconciliationBatchRecord['provider']
  ): Promise<ReconciliationBatchRecord | null> {
    const batch = [...this.batches.values()].find(
      (candidate) =>
        candidate.tenantId === tenantId &&
        candidate.storeId === storeId &&
        candidate.businessDate === businessDate &&
        candidate.provider === provider
    );

    return batch ? cloneBatch(batch) : null;
  }

  public async findBatchByIdForUpdate(
    tenantId: string,
    batchId: string
  ): Promise<ReconciliationBatchRecord | null> {
    const batch = this.batches.get(batchId);
    return batch && batch.tenantId === tenantId ? cloneBatch(batch) : null;
  }

  public async createBatch(input: CreateBatchInput): Promise<ReconciliationBatchRecord> {
    const batch: ReconciliationBatchRecord = {
      actualGrossMinor: 0,
      actualNetMinor: 0,
      actualRefundCount: 0,
      actualRefundMinor: 0,
      actualSaleCount: 0,
      businessDate: input.businessDate,
      closedAt: new Date(),
      closedBy: input.closedBy,
      createdAt: new Date(),
      currencyCode: input.currencyCode,
      discrepancyCount: input.discrepancyCount,
      expectedGrossMinor: input.expectedGrossMinor,
      expectedNetMinor: input.expectedNetMinor,
      expectedRefundCount: input.expectedRefundCount,
      expectedRefundMinor: input.expectedRefundMinor,
      expectedSaleCount: input.expectedSaleCount,
      id: randomUUID(),
      matchedAt: null,
      provider: input.provider,
      status: input.status,
      storeId: input.storeId,
      tenantId: input.tenantId,
      updatedAt: new Date()
    };

    this.batches.set(batch.id, cloneBatch(batch));
    this.expectedTransactions.set(batch.id, []);
    this.imports.set(batch.id, []);
    this.entries.set(batch.id, []);
    this.discrepancies.set(batch.id, []);

    return cloneBatch(batch);
  }

  public async appendExpectedTransactions(
    batchId: string,
    inputs: CreateExpectedTransactionInput[]
  ): Promise<ExpectedTransactionRecord[]> {
    const current = this.expectedTransactions.get(batchId) ?? [];
    const created = inputs.map<ExpectedTransactionRecord>((input) => ({
      batchId,
      createdAt: new Date(),
      currencyCode: input.currencyCode,
      feeMinor: input.feeMinor,
      grossMinor: input.grossMinor,
      id: randomUUID(),
      metadata: structuredClone(input.metadata),
      netMinor: input.netMinor,
      orderId: input.orderId,
      paymentId: input.paymentId,
      providerPaymentId: input.providerPaymentId,
      transactionType: input.transactionType
    }));

    this.expectedTransactions.set(batchId, [...current, ...created].map(cloneExpectedTransaction));
    return created.map(cloneExpectedTransaction);
  }

  public async findSettlementImport(
    batchId: string,
    importKey: string
  ): Promise<SettlementImportRecord | null> {
    const match = (this.imports.get(batchId) ?? []).find((candidate) => candidate.importKey === importKey);
    return match ? cloneSettlementImport(match) : null;
  }

  public async createSettlementImport(
    input: CreateSettlementImportInput
  ): Promise<SettlementImportRecord> {
    const record: SettlementImportRecord = {
      batchId: input.batchId,
      createdAt: new Date(),
      createdBy: input.createdBy,
      entryCount: input.entryCount,
      id: randomUUID(),
      importKey: input.importKey
    };

    const current = this.imports.get(input.batchId) ?? [];
    this.imports.set(input.batchId, [...current, cloneSettlementImport(record)]);
    return cloneSettlementImport(record);
  }

  public async appendSettlementEntries(
    batchId: string,
    importId: string,
    inputs: CreateSettlementEntryInput[]
  ): Promise<SettlementEntryRecord[]> {
    const current = this.entries.get(batchId) ?? [];
    const created = inputs.map<SettlementEntryRecord>((input) => ({
      batchId,
      createdAt: new Date(),
      currencyCode: input.currencyCode,
      entryType: input.entryType,
      externalSettlementId: input.externalSettlementId,
      feeMinor: input.feeMinor,
      grossMinor: input.grossMinor,
      id: randomUUID(),
      importId,
      metadata: structuredClone(input.metadata),
      netMinor: input.netMinor,
      providerPaymentId: input.providerPaymentId,
      settledAt: input.settledAt
    }));

    this.entries.set(batchId, [...current, ...created].map(cloneSettlementEntry));
    return created.map(cloneSettlementEntry);
  }

  public async createDiscrepancies(
    batchId: string,
    inputs: Array<{
      type: ReconciliationDiscrepancyRecord['type'];
      paymentId: string | null;
      providerPaymentId: string | null;
      currencyCode: string | null;
      expectedNetMinor: number | null;
      actualNetMinor: number | null;
      detail: string;
      metadata: Record<string, unknown>;
    }>
  ): Promise<ReconciliationDiscrepancyRecord[]> {
    const current = this.discrepancies.get(batchId) ?? [];
    const created = inputs.map<ReconciliationDiscrepancyRecord>((input) => ({
      actualNetMinor: input.actualNetMinor,
      batchId,
      createdAt: new Date(),
      currencyCode: input.currencyCode,
      detail: input.detail,
      expectedNetMinor: input.expectedNetMinor,
      id: randomUUID(),
      metadata: structuredClone(input.metadata),
      paymentId: input.paymentId,
      providerPaymentId: input.providerPaymentId,
      resolutionNote: null,
      resolvedAt: null,
      resolvedBy: null,
      status: 'open',
      type: input.type,
      updatedAt: new Date()
    }));

    this.discrepancies.set(batchId, [...current, ...created].map(cloneDiscrepancy));
    return created.map(cloneDiscrepancy);
  }

  public async getSnapshotByBatchId(batchId: string): Promise<ReconciliationSnapshotRecord | null> {
    const snapshot = this.snapshots.get(batchId);
    return snapshot ? cloneSnapshot(snapshot) : null;
  }

  public async createSnapshot(input: CreateSnapshotInput): Promise<ReconciliationSnapshotRecord> {
    const snapshot: ReconciliationSnapshotRecord = {
      actualNetMinor: input.actualNetMinor,
      actualRefundCount: input.actualRefundCount,
      actualSaleCount: input.actualSaleCount,
      batchId: input.batchId,
      discrepancyCount: input.discrepancyCount,
      expectedNetMinor: input.expectedNetMinor,
      expectedRefundCount: input.expectedRefundCount,
      expectedSaleCount: input.expectedSaleCount,
      generatedAt: new Date(),
      id: randomUUID()
    };

    this.snapshots.set(input.batchId, cloneSnapshot(snapshot));
    return cloneSnapshot(snapshot);
  }

  public async updateBatch(input: UpdateBatchInput): Promise<ReconciliationBatchRecord> {
    const batch = this.batches.get(input.batchId);

    if (!batch) {
      throw new Error('Batch not found.');
    }

    if (input.status !== undefined) {
      batch.status = input.status;
    }
    if (input.actualSaleCount !== undefined) {
      batch.actualSaleCount = input.actualSaleCount;
    }
    if (input.actualRefundCount !== undefined) {
      batch.actualRefundCount = input.actualRefundCount;
    }
    if (input.actualGrossMinor !== undefined) {
      batch.actualGrossMinor = input.actualGrossMinor;
    }
    if (input.actualRefundMinor !== undefined) {
      batch.actualRefundMinor = input.actualRefundMinor;
    }
    if (input.actualNetMinor !== undefined) {
      batch.actualNetMinor = input.actualNetMinor;
    }
    if (input.discrepancyCount !== undefined) {
      batch.discrepancyCount = input.discrepancyCount;
    }
    if (input.matchedAt !== undefined) {
      batch.matchedAt = input.matchedAt;
    }

    batch.updatedAt = new Date();
    this.batches.set(batch.id, cloneBatch(batch));
    return cloneBatch(batch);
  }

  public async findDiscrepancyByIdForUpdate(
    tenantId: string,
    batchId: string,
    discrepancyId: string
  ): Promise<ReconciliationDiscrepancyRecord | null> {
    const batch = this.batches.get(batchId);

    if (!batch || batch.tenantId !== tenantId) {
      return null;
    }

    const discrepancy = (this.discrepancies.get(batchId) ?? []).find(
      (candidate) => candidate.id === discrepancyId
    );

    return discrepancy ? cloneDiscrepancy(discrepancy) : null;
  }

  public async updateDiscrepancyResolution(
    input: UpdateDiscrepancyResolutionInput
  ): Promise<ReconciliationDiscrepancyRecord> {
    for (const [batchId, discrepancies] of this.discrepancies.entries()) {
      const discrepancy = discrepancies.find((candidate) => candidate.id === input.discrepancyId);

      if (!discrepancy) {
        continue;
      }

      discrepancy.status = input.status;
      discrepancy.resolutionNote = input.resolutionNote;
      discrepancy.resolvedAt = input.resolvedAt;
      discrepancy.resolvedBy = input.resolvedBy;
      discrepancy.updatedAt = new Date();
      this.discrepancies.set(batchId, discrepancies.map(cloneDiscrepancy));
      return cloneDiscrepancy(discrepancy);
    }

    throw new Error('Discrepancy not found.');
  }

  public async countOpenDiscrepancies(batchId: string): Promise<number> {
    return (this.discrepancies.get(batchId) ?? []).filter((candidate) => candidate.status === 'open')
      .length;
  }

  public async getBatchDetail(
    tenantId: string,
    batchId: string
  ): Promise<ReconciliationBatchDetail | null> {
    const batch = this.batches.get(batchId);

    if (!batch || batch.tenantId !== tenantId) {
      return null;
    }

    return {
      ...cloneBatch(batch),
      discrepancies: (this.discrepancies.get(batchId) ?? []).map(cloneDiscrepancy),
      expectedTransactions: (this.expectedTransactions.get(batchId) ?? []).map(cloneExpectedTransaction),
      imports: (this.imports.get(batchId) ?? []).map(cloneSettlementImport),
      settlementEntries: (this.entries.get(batchId) ?? []).map(cloneSettlementEntry),
      snapshot: this.snapshots.get(batchId) ? cloneSnapshot(this.snapshots.get(batchId)!) : null
    };
  }

  public async listBatchSummaries(
    tenantId: string,
    filters: SummaryFilter
  ): Promise<BatchSummaryItem[]> {
    return [...this.batches.values()]
      .filter(
        (batch) =>
          batch.tenantId === tenantId &&
          batch.businessDate >= filters.dateFrom &&
          batch.businessDate <= filters.dateTo &&
          (filters.storeId ? batch.storeId === filters.storeId : true)
      )
      .sort((left, right) => right.businessDate.localeCompare(left.businessDate))
      .map((batch) => ({
        actualNetMinor: batch.actualNetMinor,
        batchId: batch.id,
        businessDate: batch.businessDate,
        currencyCode: batch.currencyCode,
        discrepancyCount: batch.discrepancyCount,
        expectedNetMinor: batch.expectedNetMinor,
        generatedAt: this.snapshots.get(batch.id)?.generatedAt ?? null,
        provider: batch.provider,
        status: batch.status,
        storeId: batch.storeId
      }));
  }
}

export class InMemoryAuditLogRepository implements AuditLogRepository {
  public readonly items: AuditLogInput[] = [];

  public async append(input: AuditLogInput): Promise<void> {
    this.items.push(structuredClone(input));
  }
}

export class InMemoryOutboxRepository implements OutboxRepository {
  public readonly items: Array<{ topic: string; eventKey: string; payload: Record<string, unknown> }> = [];

  public async enqueue(input: {
    topic: string;
    eventKey: string;
    payload: Record<string, unknown>;
  }): Promise<void> {
    this.items.push(structuredClone(input));
  }
}

export interface ReconciliationUnitTestContext {
  context: ApplicationContext;
  reconciliation: InMemoryReconciliationRepository;
  auditLogs: InMemoryAuditLogRepository;
  outbox: InMemoryOutboxRepository;
}

export const createUnitTestContext = (): ReconciliationUnitTestContext => {
  const config = createTestConfig();
  const reconciliation = new InMemoryReconciliationRepository();
  const auditLogs = new InMemoryAuditLogRepository();
  const outbox = new InMemoryOutboxRepository();

  return {
    auditLogs,
    context: {
      config,
      database: new FakeDatabase() as unknown as PgDatabase,
      metrics: new ReconciliationMetrics(),
      repositories: {
        auditLogs,
        outbox,
        reconciliation
      },
      tokenVerifier: new TokenVerifier(config)
    },
    outbox,
    reconciliation
  };
};

const cloneBatch = (value: ReconciliationBatchRecord): ReconciliationBatchRecord => ({
  ...structuredClone(value),
  closedAt: new Date(value.closedAt),
  createdAt: new Date(value.createdAt),
  matchedAt: value.matchedAt ? new Date(value.matchedAt) : null,
  updatedAt: new Date(value.updatedAt)
});

const cloneExpectedTransaction = (value: ExpectedTransactionRecord): ExpectedTransactionRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt)
});

const cloneSettlementImport = (value: SettlementImportRecord): SettlementImportRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt)
});

const cloneSettlementEntry = (value: SettlementEntryRecord): SettlementEntryRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt),
  settledAt: new Date(value.settledAt)
});

const cloneDiscrepancy = (
  value: ReconciliationDiscrepancyRecord
): ReconciliationDiscrepancyRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt),
  resolvedAt: value.resolvedAt ? new Date(value.resolvedAt) : null,
  updatedAt: new Date(value.updatedAt)
});

const cloneSnapshot = (value: ReconciliationSnapshotRecord): ReconciliationSnapshotRecord => ({
  ...structuredClone(value),
  generatedAt: new Date(value.generatedAt)
});
