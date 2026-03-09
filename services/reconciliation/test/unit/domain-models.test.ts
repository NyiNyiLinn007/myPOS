import { describe, expect, it } from 'vitest';

import {
  buildDiscrepancies,
  buildSummaryAggregate,
  calculateActualTotals,
  calculateExpectedTotals,
  findDuplicateExpectedTransactionKeys,
  normalizeCurrencyCode
} from '../../src/domain/models';

describe('reconciliation domain helpers', () => {
  it('normalizes currencies and detects duplicate expected transactions', () => {
    expect(normalizeCurrencyCode(' mmk ')).toBe('MMK');
    expect(
      findDuplicateExpectedTransactionKeys([
        {
          currencyCode: 'MMK',
          feeMinor: 0,
          grossMinor: 100,
          metadata: {},
          netMinor: 100,
          orderId: 'order-1',
          paymentId: 'payment-1',
          providerPaymentId: 'provider-1',
          transactionType: 'sale'
        },
        {
          currencyCode: 'MMK',
          feeMinor: 0,
          grossMinor: 100,
          metadata: {},
          netMinor: 100,
          orderId: 'order-2',
          paymentId: 'payment-2',
          providerPaymentId: 'provider-1',
          transactionType: 'sale'
        }
      ])
    ).toEqual(['sale:provider-1']);
  });

  it('calculates expected and actual totals with refunds and adjustments', () => {
    expect(
      calculateExpectedTotals([
        {
          currencyCode: 'MMK',
          feeMinor: 0,
          grossMinor: 500,
          metadata: {},
          netMinor: 500,
          orderId: 'order-1',
          paymentId: 'payment-1',
          providerPaymentId: 'provider-1',
          transactionType: 'sale'
        },
        {
          currencyCode: 'MMK',
          feeMinor: 0,
          grossMinor: 100,
          metadata: {},
          netMinor: 100,
          orderId: 'order-2',
          paymentId: 'payment-2',
          providerPaymentId: 'provider-2',
          transactionType: 'refund'
        }
      ])
    ).toMatchObject({
      grossMinor: 500,
      netMinor: 400,
      refundCount: 1,
      saleCount: 1
    });

    expect(
      calculateActualTotals([
        {
          currencyCode: 'MMK',
          entryType: 'sale',
          externalSettlementId: 'set-1',
          feeMinor: 0,
          grossMinor: 500,
          metadata: {},
          netMinor: 500,
          providerPaymentId: 'provider-1',
          settledAt: new Date('2026-03-09T00:00:00.000Z')
        },
        {
          currencyCode: 'MMK',
          entryType: 'fee_adjustment',
          externalSettlementId: 'set-2',
          feeMinor: 0,
          grossMinor: 0,
          metadata: {},
          netMinor: 20,
          providerPaymentId: null,
          settledAt: new Date('2026-03-09T00:00:00.000Z')
        }
      ])
    ).toMatchObject({
      grossMinor: 500,
      netMinor: 480,
      saleCount: 1
    });
  });

  it('builds missing, mismatched, unexpected, and chargeback discrepancies', () => {
    const discrepancies = buildDiscrepancies(
      [
        {
          currencyCode: 'MMK',
          feeMinor: 0,
          grossMinor: 500,
          metadata: {},
          netMinor: 500,
          orderId: 'order-1',
          paymentId: 'payment-1',
          providerPaymentId: 'provider-1',
          transactionType: 'sale'
        },
        {
          currencyCode: 'MMK',
          feeMinor: 0,
          grossMinor: 100,
          metadata: {},
          netMinor: 100,
          orderId: 'order-2',
          paymentId: 'payment-2',
          providerPaymentId: 'provider-2',
          transactionType: 'refund'
        }
      ],
      [
        {
          currencyCode: 'MMK',
          entryType: 'sale',
          externalSettlementId: 'set-1',
          feeMinor: 0,
          grossMinor: 450,
          metadata: {},
          netMinor: 450,
          providerPaymentId: 'provider-1',
          settledAt: new Date('2026-03-09T00:00:00.000Z')
        },
        {
          currencyCode: 'MMK',
          entryType: 'sale',
          externalSettlementId: 'set-extra',
          feeMinor: 0,
          grossMinor: 50,
          metadata: {},
          netMinor: 50,
          providerPaymentId: 'provider-extra',
          settledAt: new Date('2026-03-09T00:00:00.000Z')
        },
        {
          currencyCode: 'MMK',
          entryType: 'chargeback',
          externalSettlementId: 'set-chargeback',
          feeMinor: 0,
          grossMinor: 0,
          metadata: {},
          netMinor: 300,
          providerPaymentId: 'provider-3',
          settledAt: new Date('2026-03-09T00:00:00.000Z')
        }
      ]
    );

    expect(discrepancies.map((item) => item.type)).toEqual([
      'chargeback',
      'amount_mismatch',
      'missing_settlement',
      'unexpected_settlement'
    ]);
  });

  it('aggregates batch summary totals', () => {
    expect(
      buildSummaryAggregate([
        {
          actualNetMinor: 500,
          batchId: 'batch-1',
          businessDate: '2026-03-09',
          currencyCode: 'MMK',
          discrepancyCount: 0,
          expectedNetMinor: 500,
          generatedAt: new Date('2026-03-09T00:00:00.000Z'),
          provider: 'psp-sim',
          status: 'matched',
          storeId: 'store-1'
        },
        {
          actualNetMinor: 300,
          batchId: 'batch-2',
          businessDate: '2026-03-10',
          currencyCode: 'MMK',
          discrepancyCount: 2,
          expectedNetMinor: 450,
          generatedAt: new Date('2026-03-10T00:00:00.000Z'),
          provider: 'stripe',
          status: 'needs_review',
          storeId: 'store-1'
        }
      ])
    ).toMatchObject({
      actualNetMinor: 800,
      batchCount: 2,
      matchedCount: 1,
      openDiscrepancyCount: 2,
      reviewCount: 1
    });
  });
});
