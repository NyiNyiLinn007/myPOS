import type { PoolClient } from 'pg';

import type {
  AuditLogInput,
  BatchSummaryItem,
  DiscrepancyDraft,
  ExpectedTransactionDraft,
  ExpectedTransactionRecord,
  OutboxEventInput,
  ReconciliationBatchDetail,
  ReconciliationBatchRecord,
  ReconciliationDiscrepancyRecord,
  ReconciliationSnapshotRecord,
  ReconciliationBatchStatus,
  SettlementEntryDraft,
  SettlementEntryRecord,
  SettlementImportRecord,
  SettlementProviderName
} from '../../domain/models';

export interface CreateBatchInput {
  tenantId: string;
  storeId: string;
  businessDate: string;
  provider: SettlementProviderName;
  currencyCode: string;
  status: ReconciliationBatchStatus;
  expectedSaleCount: number;
  expectedRefundCount: number;
  expectedGrossMinor: number;
  expectedRefundMinor: number;
  expectedNetMinor: number;
  discrepancyCount: number;
  closedBy: string;
}

export interface CreateExpectedTransactionInput extends ExpectedTransactionDraft {}

export interface CreateSettlementImportInput {
  batchId: string;
  importKey: string;
  entryCount: number;
  createdBy: string;
}

export interface CreateSettlementEntryInput extends SettlementEntryDraft {}

export interface CreateSnapshotInput {
  batchId: string;
  expectedSaleCount: number;
  actualSaleCount: number;
  expectedRefundCount: number;
  actualRefundCount: number;
  expectedNetMinor: number;
  actualNetMinor: number;
  discrepancyCount: number;
}

export interface UpdateBatchInput {
  batchId: string;
  status?: ReconciliationBatchStatus | undefined;
  actualSaleCount?: number | undefined;
  actualRefundCount?: number | undefined;
  actualGrossMinor?: number | undefined;
  actualRefundMinor?: number | undefined;
  actualNetMinor?: number | undefined;
  discrepancyCount?: number | undefined;
  matchedAt?: Date | null | undefined;
}

export interface UpdateDiscrepancyResolutionInput {
  discrepancyId: string;
  status: ReconciliationDiscrepancyRecord['status'];
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
}

export interface SummaryFilter {
  dateFrom: string;
  dateTo: string;
  storeId?: string | undefined;
}

export interface ReconciliationRepository {
  findBatchByStoreDateProvider(
    tenantId: string,
    storeId: string,
    businessDate: string,
    provider: SettlementProviderName,
    client?: PoolClient
  ): Promise<ReconciliationBatchRecord | null>;
  findBatchByIdForUpdate(
    tenantId: string,
    batchId: string,
    client: PoolClient
  ): Promise<ReconciliationBatchRecord | null>;
  createBatch(input: CreateBatchInput, client: PoolClient): Promise<ReconciliationBatchRecord>;
  appendExpectedTransactions(
    batchId: string,
    inputs: CreateExpectedTransactionInput[],
    client: PoolClient
  ): Promise<ExpectedTransactionRecord[]>;
  findSettlementImport(
    batchId: string,
    importKey: string,
    client?: PoolClient
  ): Promise<SettlementImportRecord | null>;
  createSettlementImport(
    input: CreateSettlementImportInput,
    client: PoolClient
  ): Promise<SettlementImportRecord>;
  appendSettlementEntries(
    batchId: string,
    importId: string,
    inputs: CreateSettlementEntryInput[],
    client: PoolClient
  ): Promise<SettlementEntryRecord[]>;
  createDiscrepancies(
    batchId: string,
    inputs: DiscrepancyDraft[],
    client: PoolClient
  ): Promise<ReconciliationDiscrepancyRecord[]>;
  getSnapshotByBatchId(
    batchId: string,
    client?: PoolClient
  ): Promise<ReconciliationSnapshotRecord | null>;
  createSnapshot(
    input: CreateSnapshotInput,
    client: PoolClient
  ): Promise<ReconciliationSnapshotRecord>;
  updateBatch(input: UpdateBatchInput, client: PoolClient): Promise<ReconciliationBatchRecord>;
  findDiscrepancyByIdForUpdate(
    tenantId: string,
    batchId: string,
    discrepancyId: string,
    client: PoolClient
  ): Promise<ReconciliationDiscrepancyRecord | null>;
  updateDiscrepancyResolution(
    input: UpdateDiscrepancyResolutionInput,
    client: PoolClient
  ): Promise<ReconciliationDiscrepancyRecord>;
  countOpenDiscrepancies(batchId: string, client?: PoolClient): Promise<number>;
  getBatchDetail(
    tenantId: string,
    batchId: string,
    client?: PoolClient
  ): Promise<ReconciliationBatchDetail | null>;
  listBatchSummaries(
    tenantId: string,
    filters: SummaryFilter,
    client?: PoolClient
  ): Promise<BatchSummaryItem[]>;
}

export interface AuditLogRepository {
  append(input: AuditLogInput, client?: PoolClient): Promise<void>;
}

export interface OutboxRepository {
  enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void>;
}
