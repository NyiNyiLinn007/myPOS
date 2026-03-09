import type { PoolClient } from 'pg';

import type {
  BatchSummaryItem,
  ExpectedTransactionRecord,
  ReconciliationBatchDetail,
  ReconciliationBatchRecord,
  ReconciliationDiscrepancyRecord,
  ReconciliationSnapshotRecord,
  SettlementEntryRecord,
  SettlementImportRecord,
  SettlementProviderName
} from '../../domain/models';
import type { PgDatabase } from '../database';

import type {
  CreateBatchInput,
  CreateExpectedTransactionInput,
  CreateSettlementEntryInput,
  CreateSettlementImportInput,
  CreateSnapshotInput,
  ReconciliationRepository,
  SummaryFilter,
  UpdateBatchInput,
  UpdateDiscrepancyResolutionInput
} from './contracts';

type BatchRow = {
  id: string;
  tenant_id: string;
  store_id: string;
  business_date: string;
  provider: SettlementProviderName;
  currency_code: string;
  status: ReconciliationBatchRecord['status'];
  expected_sale_count: number;
  expected_refund_count: number;
  expected_gross_minor: string | number;
  expected_refund_minor: string | number;
  expected_net_minor: string | number;
  actual_sale_count: number;
  actual_refund_count: number;
  actual_gross_minor: string | number;
  actual_refund_minor: string | number;
  actual_net_minor: string | number;
  discrepancy_count: number;
  closed_by: string;
  closed_at: Date;
  matched_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type ExpectedTransactionRow = {
  id: string;
  batch_id: string;
  payment_id: string;
  order_id: string;
  provider_payment_id: string;
  transaction_type: ExpectedTransactionRecord['transactionType'];
  currency_code: string;
  gross_minor: string | number;
  fee_minor: string | number;
  net_minor: string | number;
  metadata: Record<string, unknown>;
  created_at: Date;
};

type SettlementImportRow = {
  id: string;
  batch_id: string;
  import_key: string;
  entry_count: number;
  created_by: string;
  created_at: Date;
};

type SettlementEntryRow = {
  id: string;
  batch_id: string;
  import_id: string;
  external_settlement_id: string;
  provider_payment_id: string | null;
  entry_type: SettlementEntryRecord['entryType'];
  currency_code: string;
  gross_minor: string | number;
  fee_minor: string | number;
  net_minor: string | number;
  settled_at: Date;
  metadata: Record<string, unknown>;
  created_at: Date;
};

type DiscrepancyRow = {
  id: string;
  batch_id: string;
  type: ReconciliationDiscrepancyRecord['type'];
  status: ReconciliationDiscrepancyRecord['status'];
  payment_id: string | null;
  provider_payment_id: string | null;
  currency_code: string | null;
  expected_net_minor: string | number | null;
  actual_net_minor: string | number | null;
  detail: string;
  metadata: Record<string, unknown>;
  resolution_note: string | null;
  resolved_by: string | null;
  resolved_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type SnapshotRow = {
  id: string;
  batch_id: string;
  expected_sale_count: number;
  actual_sale_count: number;
  expected_refund_count: number;
  actual_refund_count: number;
  expected_net_minor: string | number;
  actual_net_minor: string | number;
  discrepancy_count: number;
  generated_at: Date;
};

type SummaryRow = {
  batch_id: string;
  store_id: string;
  business_date: string;
  provider: SettlementProviderName;
  currency_code: string;
  status: ReconciliationBatchRecord['status'];
  expected_net_minor: string | number;
  actual_net_minor: string | number;
  discrepancy_count: number;
  generated_at: Date | null;
};

export class PostgresReconciliationRepository implements ReconciliationRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async findBatchByStoreDateProvider(
    tenantId: string,
    storeId: string,
    businessDate: string,
    provider: SettlementProviderName,
    client?: PoolClient
  ): Promise<ReconciliationBatchRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<BatchRow>(
      `
        SELECT *
        FROM reconciliation_batches
        WHERE tenant_id = $1
          AND store_id = $2
          AND business_date = $3
          AND provider = $4
      `,
      [tenantId, storeId, businessDate, provider]
    );

    return result.rows[0] ? mapBatch(result.rows[0]) : null;
  }

  public async findBatchByIdForUpdate(
    tenantId: string,
    batchId: string,
    client: PoolClient
  ): Promise<ReconciliationBatchRecord | null> {
    const result = await client.query<BatchRow>(
      `
        SELECT *
        FROM reconciliation_batches
        WHERE tenant_id = $1 AND id = $2
        FOR UPDATE
      `,
      [tenantId, batchId]
    );

    return result.rows[0] ? mapBatch(result.rows[0]) : null;
  }

  public async createBatch(
    input: CreateBatchInput,
    client: PoolClient
  ): Promise<ReconciliationBatchRecord> {
    const result = await client.query<BatchRow>(
      `
        INSERT INTO reconciliation_batches (
          tenant_id,
          store_id,
          business_date,
          provider,
          currency_code,
          status,
          expected_sale_count,
          expected_refund_count,
          expected_gross_minor,
          expected_refund_minor,
          expected_net_minor,
          discrepancy_count,
          closed_by
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13
        )
        RETURNING *
      `,
      [
        input.tenantId,
        input.storeId,
        input.businessDate,
        input.provider,
        input.currencyCode,
        input.status,
        input.expectedSaleCount,
        input.expectedRefundCount,
        input.expectedGrossMinor,
        input.expectedRefundMinor,
        input.expectedNetMinor,
        input.discrepancyCount,
        input.closedBy
      ]
    );

    return mapBatch(result.rows[0]!);
  }

  public async appendExpectedTransactions(
    batchId: string,
    inputs: CreateExpectedTransactionInput[],
    client: PoolClient
  ): Promise<ExpectedTransactionRecord[]> {
    const records: ExpectedTransactionRecord[] = [];

    for (const input of inputs) {
      const result = await client.query<ExpectedTransactionRow>(
        `
          INSERT INTO expected_transactions (
            batch_id,
            payment_id,
            order_id,
            provider_payment_id,
            transaction_type,
            currency_code,
            gross_minor,
            fee_minor,
            net_minor,
            metadata
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB)
          RETURNING *
        `,
        [
          batchId,
          input.paymentId,
          input.orderId,
          input.providerPaymentId,
          input.transactionType,
          input.currencyCode,
          input.grossMinor,
          input.feeMinor,
          input.netMinor,
          JSON.stringify(input.metadata)
        ]
      );

      records.push(mapExpectedTransaction(result.rows[0]!));
    }

    return records;
  }

  public async findSettlementImport(
    batchId: string,
    importKey: string,
    client?: PoolClient
  ): Promise<SettlementImportRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SettlementImportRow>(
      `
        SELECT *
        FROM settlement_imports
        WHERE batch_id = $1 AND import_key = $2
      `,
      [batchId, importKey]
    );

    return result.rows[0] ? mapSettlementImport(result.rows[0]) : null;
  }

  public async createSettlementImport(
    input: CreateSettlementImportInput,
    client: PoolClient
  ): Promise<SettlementImportRecord> {
    const result = await client.query<SettlementImportRow>(
      `
        INSERT INTO settlement_imports (
          batch_id,
          import_key,
          entry_count,
          created_by
        )
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `,
      [input.batchId, input.importKey, input.entryCount, input.createdBy]
    );

    return mapSettlementImport(result.rows[0]!);
  }

  public async appendSettlementEntries(
    batchId: string,
    importId: string,
    inputs: CreateSettlementEntryInput[],
    client: PoolClient
  ): Promise<SettlementEntryRecord[]> {
    const records: SettlementEntryRecord[] = [];

    for (const input of inputs) {
      const result = await client.query<SettlementEntryRow>(
        `
          INSERT INTO settlement_entries (
            batch_id,
            import_id,
            external_settlement_id,
            provider_payment_id,
            entry_type,
            currency_code,
            gross_minor,
            fee_minor,
            net_minor,
            settled_at,
            metadata
          )
          VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::JSONB
          )
          RETURNING *
        `,
        [
          batchId,
          importId,
          input.externalSettlementId,
          input.providerPaymentId,
          input.entryType,
          input.currencyCode,
          input.grossMinor,
          input.feeMinor,
          input.netMinor,
          input.settledAt,
          JSON.stringify(input.metadata)
        ]
      );

      records.push(mapSettlementEntry(result.rows[0]!));
    }

    return records;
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
    }>,
    client: PoolClient
  ): Promise<ReconciliationDiscrepancyRecord[]> {
    const records: ReconciliationDiscrepancyRecord[] = [];

    for (const input of inputs) {
      const result = await client.query<DiscrepancyRow>(
        `
          INSERT INTO reconciliation_discrepancies (
            batch_id,
            type,
            status,
            payment_id,
            provider_payment_id,
            currency_code,
            expected_net_minor,
            actual_net_minor,
            detail,
            metadata
          )
          VALUES (
            $1, $2, 'open', $3, $4, $5, $6, $7, $8, $9::JSONB
          )
          RETURNING *
        `,
        [
          batchId,
          input.type,
          input.paymentId,
          input.providerPaymentId,
          input.currencyCode,
          input.expectedNetMinor,
          input.actualNetMinor,
          input.detail,
          JSON.stringify(input.metadata)
        ]
      );

      records.push(mapDiscrepancy(result.rows[0]!));
    }

    return records;
  }

  public async getSnapshotByBatchId(
    batchId: string,
    client?: PoolClient
  ): Promise<ReconciliationSnapshotRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SnapshotRow>(
      `
        SELECT *
        FROM reconciliation_snapshots
        WHERE batch_id = $1
      `,
      [batchId]
    );

    return result.rows[0] ? mapSnapshot(result.rows[0]) : null;
  }

  public async createSnapshot(
    input: CreateSnapshotInput,
    client: PoolClient
  ): Promise<ReconciliationSnapshotRecord> {
    const result = await client.query<SnapshotRow>(
      `
        INSERT INTO reconciliation_snapshots (
          batch_id,
          expected_sale_count,
          actual_sale_count,
          expected_refund_count,
          actual_refund_count,
          expected_net_minor,
          actual_net_minor,
          discrepancy_count
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING *
      `,
      [
        input.batchId,
        input.expectedSaleCount,
        input.actualSaleCount,
        input.expectedRefundCount,
        input.actualRefundCount,
        input.expectedNetMinor,
        input.actualNetMinor,
        input.discrepancyCount
      ]
    );

    return mapSnapshot(result.rows[0]!);
  }

  public async updateBatch(input: UpdateBatchInput, client: PoolClient): Promise<ReconciliationBatchRecord> {
    const fields: string[] = [];
    const values: unknown[] = [];

    const appendField = (name: string, value: unknown) => {
      values.push(value);
      fields.push(`${name} = $${values.length}`);
    };

    if (input.status !== undefined) {
      appendField('status', input.status);
    }
    if (input.actualSaleCount !== undefined) {
      appendField('actual_sale_count', input.actualSaleCount);
    }
    if (input.actualRefundCount !== undefined) {
      appendField('actual_refund_count', input.actualRefundCount);
    }
    if (input.actualGrossMinor !== undefined) {
      appendField('actual_gross_minor', input.actualGrossMinor);
    }
    if (input.actualRefundMinor !== undefined) {
      appendField('actual_refund_minor', input.actualRefundMinor);
    }
    if (input.actualNetMinor !== undefined) {
      appendField('actual_net_minor', input.actualNetMinor);
    }
    if (input.discrepancyCount !== undefined) {
      appendField('discrepancy_count', input.discrepancyCount);
    }
    if (input.matchedAt !== undefined) {
      appendField('matched_at', input.matchedAt);
    }

    values.push(input.batchId);
    const result = await client.query<BatchRow>(
      `
        UPDATE reconciliation_batches
        SET ${fields.join(', ')}
        WHERE id = $${values.length}
        RETURNING *
      `,
      values
    );

    return mapBatch(result.rows[0]!);
  }

  public async findDiscrepancyByIdForUpdate(
    tenantId: string,
    batchId: string,
    discrepancyId: string,
    client: PoolClient
  ): Promise<ReconciliationDiscrepancyRecord | null> {
    const result = await client.query<DiscrepancyRow>(
      `
        SELECT d.*
        FROM reconciliation_discrepancies d
        INNER JOIN reconciliation_batches b
          ON b.id = d.batch_id
        WHERE b.tenant_id = $1
          AND d.batch_id = $2
          AND d.id = $3
        FOR UPDATE
      `,
      [tenantId, batchId, discrepancyId]
    );

    return result.rows[0] ? mapDiscrepancy(result.rows[0]) : null;
  }

  public async updateDiscrepancyResolution(
    input: UpdateDiscrepancyResolutionInput,
    client: PoolClient
  ): Promise<ReconciliationDiscrepancyRecord> {
    const result = await client.query<DiscrepancyRow>(
      `
        UPDATE reconciliation_discrepancies
        SET
          status = $1,
          resolution_note = $2,
          resolved_by = $3,
          resolved_at = $4
        WHERE id = $5
        RETURNING *
      `,
      [input.status, input.resolutionNote, input.resolvedBy, input.resolvedAt, input.discrepancyId]
    );

    return mapDiscrepancy(result.rows[0]!);
  }

  public async countOpenDiscrepancies(batchId: string, client?: PoolClient): Promise<number> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<{ count: string }>(
      `
        SELECT COUNT(*)::TEXT AS count
        FROM reconciliation_discrepancies
        WHERE batch_id = $1 AND status = 'open'
      `,
      [batchId]
    );

    return Number(result.rows[0]?.count ?? 0);
  }

  public async getBatchDetail(
    tenantId: string,
    batchId: string,
    client?: PoolClient
  ): Promise<ReconciliationBatchDetail | null> {
    const executor = client ?? this.database.pool;
    const batchResult = await executor.query<BatchRow>(
      `
        SELECT *
        FROM reconciliation_batches
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, batchId]
    );
    const batchRow = batchResult.rows[0];

    if (!batchRow) {
      return null;
    }

    const [expectedResult, importResult, entryResult, discrepancyResult, snapshotResult] =
      await Promise.all([
        executor.query<ExpectedTransactionRow>(
          `
            SELECT *
            FROM expected_transactions
            WHERE batch_id = $1
            ORDER BY created_at ASC
          `,
          [batchId]
        ),
        executor.query<SettlementImportRow>(
          `
            SELECT *
            FROM settlement_imports
            WHERE batch_id = $1
            ORDER BY created_at ASC
          `,
          [batchId]
        ),
        executor.query<SettlementEntryRow>(
          `
            SELECT *
            FROM settlement_entries
            WHERE batch_id = $1
            ORDER BY settled_at ASC, created_at ASC
          `,
          [batchId]
        ),
        executor.query<DiscrepancyRow>(
          `
            SELECT *
            FROM reconciliation_discrepancies
            WHERE batch_id = $1
            ORDER BY created_at ASC
          `,
          [batchId]
        ),
        executor.query<SnapshotRow>(
          `
            SELECT *
            FROM reconciliation_snapshots
            WHERE batch_id = $1
          `,
          [batchId]
        )
      ]);

    return {
      ...mapBatch(batchRow),
      discrepancies: discrepancyResult.rows.map(mapDiscrepancy),
      expectedTransactions: expectedResult.rows.map(mapExpectedTransaction),
      imports: importResult.rows.map(mapSettlementImport),
      settlementEntries: entryResult.rows.map(mapSettlementEntry),
      snapshot: snapshotResult.rows[0] ? mapSnapshot(snapshotResult.rows[0]) : null
    };
  }

  public async listBatchSummaries(
    tenantId: string,
    filters: SummaryFilter,
    client?: PoolClient
  ): Promise<BatchSummaryItem[]> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SummaryRow>(
      `
        SELECT
          b.id AS batch_id,
          b.store_id,
          b.business_date,
          b.provider,
          b.currency_code,
          b.status,
          b.expected_net_minor,
          b.actual_net_minor,
          b.discrepancy_count,
          s.generated_at
        FROM reconciliation_batches b
        LEFT JOIN reconciliation_snapshots s
          ON s.batch_id = b.id
        WHERE b.tenant_id = $1
          AND b.business_date >= $2
          AND b.business_date <= $3
          AND ($4::UUID IS NULL OR b.store_id = $4)
        ORDER BY b.business_date DESC, b.created_at DESC
      `,
      [tenantId, filters.dateFrom, filters.dateTo, filters.storeId ?? null]
    );

    return result.rows.map((row) => ({
      actualNetMinor: Number(row.actual_net_minor),
      batchId: row.batch_id,
      businessDate: row.business_date,
      currencyCode: row.currency_code,
      discrepancyCount: row.discrepancy_count,
      expectedNetMinor: Number(row.expected_net_minor),
      generatedAt: row.generated_at,
      provider: row.provider,
      status: row.status,
      storeId: row.store_id
    }));
  }
}

const mapBatch = (row: BatchRow): ReconciliationBatchRecord => ({
  actualGrossMinor: Number(row.actual_gross_minor),
  actualNetMinor: Number(row.actual_net_minor),
  actualRefundCount: row.actual_refund_count,
  actualRefundMinor: Number(row.actual_refund_minor),
  actualSaleCount: row.actual_sale_count,
  businessDate: row.business_date,
  closedAt: row.closed_at,
  closedBy: row.closed_by,
  createdAt: row.created_at,
  currencyCode: row.currency_code,
  discrepancyCount: row.discrepancy_count,
  expectedGrossMinor: Number(row.expected_gross_minor),
  expectedNetMinor: Number(row.expected_net_minor),
  expectedRefundCount: row.expected_refund_count,
  expectedRefundMinor: Number(row.expected_refund_minor),
  expectedSaleCount: row.expected_sale_count,
  id: row.id,
  matchedAt: row.matched_at,
  provider: row.provider,
  status: row.status,
  storeId: row.store_id,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

const mapExpectedTransaction = (row: ExpectedTransactionRow): ExpectedTransactionRecord => ({
  batchId: row.batch_id,
  createdAt: row.created_at,
  currencyCode: row.currency_code,
  feeMinor: Number(row.fee_minor),
  grossMinor: Number(row.gross_minor),
  id: row.id,
  metadata: row.metadata,
  netMinor: Number(row.net_minor),
  orderId: row.order_id,
  paymentId: row.payment_id,
  providerPaymentId: row.provider_payment_id,
  transactionType: row.transaction_type
});

const mapSettlementImport = (row: SettlementImportRow): SettlementImportRecord => ({
  batchId: row.batch_id,
  createdAt: row.created_at,
  createdBy: row.created_by,
  entryCount: row.entry_count,
  id: row.id,
  importKey: row.import_key
});

const mapSettlementEntry = (row: SettlementEntryRow): SettlementEntryRecord => ({
  batchId: row.batch_id,
  createdAt: row.created_at,
  currencyCode: row.currency_code,
  entryType: row.entry_type,
  externalSettlementId: row.external_settlement_id,
  feeMinor: Number(row.fee_minor),
  grossMinor: Number(row.gross_minor),
  id: row.id,
  importId: row.import_id,
  metadata: row.metadata,
  netMinor: Number(row.net_minor),
  providerPaymentId: row.provider_payment_id,
  settledAt: row.settled_at
});

const mapDiscrepancy = (row: DiscrepancyRow): ReconciliationDiscrepancyRecord => ({
  actualNetMinor: row.actual_net_minor === null ? null : Number(row.actual_net_minor),
  batchId: row.batch_id,
  createdAt: row.created_at,
  currencyCode: row.currency_code,
  detail: row.detail,
  expectedNetMinor: row.expected_net_minor === null ? null : Number(row.expected_net_minor),
  id: row.id,
  metadata: row.metadata,
  paymentId: row.payment_id,
  providerPaymentId: row.provider_payment_id,
  resolutionNote: row.resolution_note,
  resolvedAt: row.resolved_at,
  resolvedBy: row.resolved_by,
  status: row.status,
  type: row.type,
  updatedAt: row.updated_at
});

const mapSnapshot = (row: SnapshotRow): ReconciliationSnapshotRecord => ({
  actualNetMinor: Number(row.actual_net_minor),
  actualRefundCount: row.actual_refund_count,
  actualSaleCount: row.actual_sale_count,
  batchId: row.batch_id,
  discrepancyCount: row.discrepancy_count,
  expectedNetMinor: Number(row.expected_net_minor),
  expectedRefundCount: row.expected_refund_count,
  expectedSaleCount: row.expected_sale_count,
  generatedAt: row.generated_at,
  id: row.id
});
