export type TokenType = 'user' | 'service';
export type ActorType = 'user' | 'service' | 'system' | 'anonymous';
export type SettlementProviderName = 'stripe' | 'psp-sim';
export type ReconciliationBatchStatus = 'closed' | 'matched' | 'needs_review';
export type ExpectedTransactionType = 'sale' | 'refund';
export type SettlementEntryType = 'sale' | 'refund' | 'chargeback' | 'fee_adjustment';
export type DiscrepancyType =
  | 'missing_settlement'
  | 'unexpected_settlement'
  | 'amount_mismatch'
  | 'chargeback';
export type DiscrepancyStatus = 'open' | 'resolved' | 'ignored';

export const settlementProviderNames = ['stripe', 'psp-sim'] as const;

export interface ReconciliationPrincipal {
  sub: string;
  tenantId: string;
  roles: string[];
  scopes: string[];
  tokenType: TokenType;
}

export interface AuditLogInput {
  tenantId: string | null;
  aggregateType: string;
  aggregateId: string | null;
  actorType: ActorType;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface OutboxEventInput {
  topic: string;
  eventKey: string;
  payload: Record<string, unknown>;
  headers?: Record<string, unknown> | undefined;
}

export interface ReconciliationBatchRecord {
  id: string;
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
  actualSaleCount: number;
  actualRefundCount: number;
  actualGrossMinor: number;
  actualRefundMinor: number;
  actualNetMinor: number;
  discrepancyCount: number;
  closedBy: string;
  closedAt: Date;
  matchedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ExpectedTransactionRecord {
  id: string;
  batchId: string;
  paymentId: string;
  orderId: string;
  providerPaymentId: string;
  transactionType: ExpectedTransactionType;
  currencyCode: string;
  grossMinor: number;
  feeMinor: number;
  netMinor: number;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface SettlementImportRecord {
  id: string;
  batchId: string;
  importKey: string;
  entryCount: number;
  createdBy: string;
  createdAt: Date;
}

export interface SettlementEntryRecord {
  id: string;
  batchId: string;
  importId: string;
  externalSettlementId: string;
  providerPaymentId: string | null;
  entryType: SettlementEntryType;
  currencyCode: string;
  grossMinor: number;
  feeMinor: number;
  netMinor: number;
  settledAt: Date;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface ReconciliationDiscrepancyRecord {
  id: string;
  batchId: string;
  type: DiscrepancyType;
  status: DiscrepancyStatus;
  paymentId: string | null;
  providerPaymentId: string | null;
  currencyCode: string | null;
  expectedNetMinor: number | null;
  actualNetMinor: number | null;
  detail: string;
  metadata: Record<string, unknown>;
  resolutionNote: string | null;
  resolvedBy: string | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReconciliationSnapshotRecord {
  id: string;
  batchId: string;
  expectedSaleCount: number;
  actualSaleCount: number;
  expectedRefundCount: number;
  actualRefundCount: number;
  expectedNetMinor: number;
  actualNetMinor: number;
  discrepancyCount: number;
  generatedAt: Date;
}

export interface ReconciliationBatchDetail extends ReconciliationBatchRecord {
  expectedTransactions: ExpectedTransactionRecord[];
  imports: SettlementImportRecord[];
  settlementEntries: SettlementEntryRecord[];
  discrepancies: ReconciliationDiscrepancyRecord[];
  snapshot: ReconciliationSnapshotRecord | null;
}

export interface BatchSummaryItem {
  batchId: string;
  storeId: string;
  businessDate: string;
  provider: SettlementProviderName;
  currencyCode: string;
  status: ReconciliationBatchStatus;
  expectedNetMinor: number;
  actualNetMinor: number;
  discrepancyCount: number;
  generatedAt: Date | null;
}

export interface SummaryAggregate {
  batchCount: number;
  matchedCount: number;
  reviewCount: number;
  expectedNetMinor: number;
  actualNetMinor: number;
  openDiscrepancyCount: number;
}

export interface ReconciliationSummaryReport {
  items: BatchSummaryItem[];
  totals: SummaryAggregate;
}

export interface ExpectedTransactionDraft {
  paymentId: string;
  orderId: string;
  providerPaymentId: string;
  transactionType: ExpectedTransactionType;
  currencyCode: string;
  grossMinor: number;
  feeMinor: number;
  netMinor: number;
  metadata: Record<string, unknown>;
}

export interface SettlementEntryDraft {
  externalSettlementId: string;
  providerPaymentId: string | null;
  entryType: SettlementEntryType;
  currencyCode: string;
  grossMinor: number;
  feeMinor: number;
  netMinor: number;
  settledAt: Date;
  metadata: Record<string, unknown>;
}

export interface DiscrepancyDraft {
  type: DiscrepancyType;
  paymentId: string | null;
  providerPaymentId: string | null;
  currencyCode: string | null;
  expectedNetMinor: number | null;
  actualNetMinor: number | null;
  detail: string;
  metadata: Record<string, unknown>;
}

export interface ReconciliationTotals {
  saleCount: number;
  refundCount: number;
  grossMinor: number;
  refundMinor: number;
  netMinor: number;
}

export const normalizeCurrencyCode = (value: string): string => value.trim().toUpperCase();

export const buildTransactionMatchKey = (
  providerPaymentId: string,
  transactionType: ExpectedTransactionType
): string => `${transactionType}:${providerPaymentId}`;

export const findDuplicateExpectedTransactionKeys = (
  transactions: ExpectedTransactionDraft[]
): string[] => {
  const seen = new Set<string>();
  const duplicates = new Set<string>();

  for (const transaction of transactions) {
    const key = buildTransactionMatchKey(transaction.providerPaymentId, transaction.transactionType);

    if (seen.has(key)) {
      duplicates.add(key);
    }

    seen.add(key);
  }

  return [...duplicates];
};

export const calculateExpectedTotals = (
  transactions: ExpectedTransactionDraft[]
): ReconciliationTotals => {
  return transactions.reduce<ReconciliationTotals>(
    (totals, transaction) => {
      if (transaction.transactionType === 'sale') {
        totals.saleCount += 1;
        totals.grossMinor += transaction.grossMinor;
        totals.netMinor += transaction.netMinor;
        return totals;
      }

      totals.refundCount += 1;
      totals.refundMinor += transaction.grossMinor;
      totals.netMinor -= transaction.netMinor;
      return totals;
    },
    {
      grossMinor: 0,
      netMinor: 0,
      refundCount: 0,
      refundMinor: 0,
      saleCount: 0
    }
  );
};

export const calculateActualTotals = (entries: SettlementEntryDraft[]): ReconciliationTotals => {
  return entries.reduce<ReconciliationTotals>(
    (totals, entry) => {
      if (entry.entryType === 'sale') {
        totals.saleCount += 1;
        totals.grossMinor += entry.grossMinor;
        totals.netMinor += entry.netMinor;
        return totals;
      }

      if (entry.entryType === 'refund') {
        totals.refundCount += 1;
        totals.refundMinor += entry.grossMinor;
        totals.netMinor -= entry.netMinor;
        return totals;
      }

      totals.netMinor -= entry.netMinor;
      return totals;
    },
    {
      grossMinor: 0,
      netMinor: 0,
      refundCount: 0,
      refundMinor: 0,
      saleCount: 0
    }
  );
};

export const buildDiscrepancies = (
  expectedTransactions: ExpectedTransactionDraft[],
  settlementEntries: SettlementEntryDraft[]
): DiscrepancyDraft[] => {
  const discrepancies: DiscrepancyDraft[] = [];
  const settlementMap = new Map<string, SettlementEntryDraft[]>();
  const consumedSettlementIds = new Set<string>();

  for (const entry of settlementEntries) {
    if ((entry.entryType === 'sale' || entry.entryType === 'refund') && entry.providerPaymentId) {
      const key = buildTransactionMatchKey(entry.providerPaymentId, entry.entryType);
      const current = settlementMap.get(key) ?? [];
      current.push(entry);
      settlementMap.set(key, current);
      continue;
    }

    if (entry.entryType === 'chargeback') {
      discrepancies.push({
        actualNetMinor: entry.netMinor,
        currencyCode: entry.currencyCode,
        detail: `Chargeback entry ${entry.externalSettlementId} requires review.`,
        expectedNetMinor: null,
        metadata: {
          externalSettlementId: entry.externalSettlementId
        },
        paymentId: null,
        providerPaymentId: entry.providerPaymentId,
        type: 'chargeback'
      });
    }
  }

  for (const transaction of expectedTransactions) {
    const key = buildTransactionMatchKey(transaction.providerPaymentId, transaction.transactionType);
    const matches = settlementMap.get(key) ?? [];
    const primary = matches[0];

    if (!primary) {
      discrepancies.push({
        actualNetMinor: null,
        currencyCode: transaction.currencyCode,
        detail: `No settlement entry was imported for ${transaction.transactionType} ${transaction.providerPaymentId}.`,
        expectedNetMinor: transaction.netMinor,
        metadata: {
          orderId: transaction.orderId,
          transactionType: transaction.transactionType
        },
        paymentId: transaction.paymentId,
        providerPaymentId: transaction.providerPaymentId,
        type: 'missing_settlement'
      });
      continue;
    }

    consumedSettlementIds.add(primary.externalSettlementId);

    if (
      primary.currencyCode !== transaction.currencyCode ||
      primary.netMinor !== transaction.netMinor ||
      primary.grossMinor !== transaction.grossMinor
    ) {
      discrepancies.push({
        actualNetMinor: primary.netMinor,
        currencyCode: primary.currencyCode,
        detail: `Settlement entry ${primary.externalSettlementId} does not match the expected amount for ${transaction.providerPaymentId}.`,
        expectedNetMinor: transaction.netMinor,
        metadata: {
          actualGrossMinor: primary.grossMinor,
          expectedGrossMinor: transaction.grossMinor,
          transactionType: transaction.transactionType
        },
        paymentId: transaction.paymentId,
        providerPaymentId: transaction.providerPaymentId,
        type: 'amount_mismatch'
      });
    }

    for (const duplicate of matches.slice(1)) {
      consumedSettlementIds.add(duplicate.externalSettlementId);
      discrepancies.push({
        actualNetMinor: duplicate.netMinor,
        currencyCode: duplicate.currencyCode,
        detail: `Settlement entry ${duplicate.externalSettlementId} was imported more than once for ${transaction.providerPaymentId}.`,
        expectedNetMinor: transaction.netMinor,
        metadata: {
          duplicate: true,
          transactionType: duplicate.entryType
        },
        paymentId: transaction.paymentId,
        providerPaymentId: transaction.providerPaymentId,
        type: 'unexpected_settlement'
      });
    }
  }

  for (const entry of settlementEntries) {
    if (entry.entryType !== 'sale' && entry.entryType !== 'refund') {
      continue;
    }

    if (consumedSettlementIds.has(entry.externalSettlementId)) {
      continue;
    }

    discrepancies.push({
      actualNetMinor: entry.netMinor,
      currencyCode: entry.currencyCode,
      detail: `Settlement entry ${entry.externalSettlementId} did not match any expected transaction.`,
      expectedNetMinor: null,
      metadata: {
        entryType: entry.entryType
      },
      paymentId: null,
      providerPaymentId: entry.providerPaymentId,
      type: 'unexpected_settlement'
    });
  }

  return discrepancies;
};

export const buildSummaryAggregate = (items: BatchSummaryItem[]): SummaryAggregate => {
  return items.reduce<SummaryAggregate>(
    (totals, item) => {
      totals.batchCount += 1;
      totals.expectedNetMinor += item.expectedNetMinor;
      totals.actualNetMinor += item.actualNetMinor;
      totals.openDiscrepancyCount += item.discrepancyCount;

      if (item.status === 'matched') {
        totals.matchedCount += 1;
      } else {
        totals.reviewCount += 1;
      }

      return totals;
    },
    {
      actualNetMinor: 0,
      batchCount: 0,
      expectedNetMinor: 0,
      matchedCount: 0,
      openDiscrepancyCount: 0,
      reviewCount: 0
    }
  );
};
