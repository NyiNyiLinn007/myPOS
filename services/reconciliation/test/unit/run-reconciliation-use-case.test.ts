import { describe, expect, it } from 'vitest';

import { CloseBatchUseCase } from '../../src/application/close-batch-use-case';
import { IngestSettlementImportUseCase } from '../../src/application/ingest-settlement-import-use-case';
import { RunReconciliationUseCase } from '../../src/application/run-reconciliation-use-case';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['reconciliation:write', 'reconciliation:read'],
  sub: 'user-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  tokenType: 'user' as const
};

const createBatchFixture = async () => {
  const fixture = createUnitTestContext();
  const closeBatch = new CloseBatchUseCase(fixture.context);
  const ingest = new IngestSettlementImportUseCase(fixture.context);
  const batch = await closeBatch.execute({
    businessDate: '2026-03-09',
    currencyCode: 'MMK',
    expectedTransactions: [
      {
        currencyCode: 'MMK',
        feeMinor: 0,
        grossMinor: 5_000,
        metadata: {},
        netMinor: 5_000,
        orderId: '22222222-2222-2222-2222-222222222222',
        paymentId: '33333333-3333-3333-3333-333333333333',
        providerPaymentId: 'provider-sale-1',
        transactionType: 'sale'
      },
      {
        currencyCode: 'MMK',
        feeMinor: 0,
        grossMinor: 300,
        metadata: {},
        netMinor: 300,
        orderId: '44444444-4444-4444-4444-444444444444',
        paymentId: '55555555-5555-5555-5555-555555555555',
        providerPaymentId: 'provider-refund-1',
        transactionType: 'refund'
      }
    ],
    principal,
    provider: 'psp-sim',
    storeId: '66666666-6666-6666-6666-666666666666'
  });

  return { batch, fixture, ingest };
};

describe('RunReconciliationUseCase', () => {
  it('marks a batch as matched when expected and actual totals align', async () => {
    const { batch, fixture, ingest } = await createBatchFixture();
    await ingest.execute({
      batchId: batch.id,
      entries: [
        {
          currencyCode: 'MMK',
          entryType: 'sale',
          externalSettlementId: 'settlement-sale-1',
          feeMinor: 0,
          grossMinor: 5_000,
          metadata: {},
          netMinor: 5_000,
          providerPaymentId: 'provider-sale-1',
          settledAt: new Date('2026-03-09T12:00:00.000Z')
        },
        {
          currencyCode: 'MMK',
          entryType: 'refund',
          externalSettlementId: 'settlement-refund-1',
          feeMinor: 0,
          grossMinor: 300,
          metadata: {},
          netMinor: 300,
          providerPaymentId: 'provider-refund-1',
          settledAt: new Date('2026-03-09T12:30:00.000Z')
        }
      ],
      importKey: 'import-1',
      principal
    });

    const useCase = new RunReconciliationUseCase(fixture.context);
    const result = await useCase.execute({
      batchId: batch.id,
      principal
    });

    expect(result.status).toBe('matched');
    expect(result.discrepancies).toHaveLength(0);
    expect(result.snapshot?.discrepancyCount).toBe(0);
  });

  it('creates discrepancies for missing, mismatched, and chargeback entries', async () => {
    const { batch, fixture, ingest } = await createBatchFixture();
    await ingest.execute({
      batchId: batch.id,
      entries: [
        {
          currencyCode: 'MMK',
          entryType: 'sale',
          externalSettlementId: 'settlement-sale-1',
          feeMinor: 0,
          grossMinor: 4_500,
          metadata: {},
          netMinor: 4_500,
          providerPaymentId: 'provider-sale-1',
          settledAt: new Date('2026-03-09T12:00:00.000Z')
        },
        {
          currencyCode: 'MMK',
          entryType: 'chargeback',
          externalSettlementId: 'settlement-chargeback-1',
          feeMinor: 0,
          grossMinor: 0,
          metadata: {},
          netMinor: 700,
          providerPaymentId: 'provider-chargeback-1',
          settledAt: new Date('2026-03-09T12:30:00.000Z')
        }
      ],
      importKey: 'import-1',
      principal
    });

    const useCase = new RunReconciliationUseCase(fixture.context);
    const result = await useCase.execute({
      batchId: batch.id,
      principal
    });

    expect(result.status).toBe('needs_review');
    expect(result.discrepancies.map((item) => item.type)).toEqual([
      'chargeback',
      'amount_mismatch',
      'missing_settlement'
    ]);
  });

  it('returns the existing snapshot when matching is retried', async () => {
    const { batch, fixture, ingest } = await createBatchFixture();
    await ingest.execute({
      batchId: batch.id,
      entries: [],
      importKey: 'import-empty',
      principal
    }).catch(() => undefined);

    const useCase = new RunReconciliationUseCase(fixture.context);
    await useCase.execute({
      batchId: batch.id,
      principal
    });

    await expect(
      useCase.execute({
        batchId: batch.id,
        principal
      })
    ).resolves.toMatchObject({
      id: batch.id
    });
  });
});
