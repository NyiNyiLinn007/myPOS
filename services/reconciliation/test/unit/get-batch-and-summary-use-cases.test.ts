import { describe, expect, it } from 'vitest';

import { CloseBatchUseCase } from '../../src/application/close-batch-use-case';
import { GetBatchUseCase } from '../../src/application/get-batch-use-case';
import { GetReconciliationSummaryUseCase } from '../../src/application/get-reconciliation-summary-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['reconciliation:write', 'reconciliation:read'],
  sub: 'user-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  tokenType: 'user' as const
};

const makeTransaction = (paymentId: string, providerPaymentId: string) => ({
  currencyCode: 'MMK',
  feeMinor: 0,
  grossMinor: 5_000,
  metadata: {},
  netMinor: 5_000,
  orderId: paymentId,
  paymentId,
  providerPaymentId,
  transactionType: 'sale' as const
});

describe('GetBatchUseCase and GetReconciliationSummaryUseCase', () => {
  it('fetches batch detail and rejects missing batches', async () => {
    const fixture = createUnitTestContext();
    const closeBatch = new CloseBatchUseCase(fixture.context);
    const getBatch = new GetBatchUseCase(fixture.context);

    const batch = await closeBatch.execute({
      businessDate: '2026-03-09',
      currencyCode: 'MMK',
      expectedTransactions: [makeTransaction('22222222-2222-2222-2222-222222222222', 'provider-1')],
      principal,
      provider: 'psp-sim',
      storeId: '66666666-6666-6666-6666-666666666666'
    });

    await expect(
      getBatch.execute({
        batchId: batch.id,
        principal
      })
    ).resolves.toMatchObject({
      id: batch.id
    });

    await expect(
      getBatch.execute({
        batchId: 'missing',
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('returns reconciliation summary aggregates', async () => {
    const fixture = createUnitTestContext();
    const closeBatch = new CloseBatchUseCase(fixture.context);
    const getSummary = new GetReconciliationSummaryUseCase(fixture.context);

    const first = await closeBatch.execute({
      businessDate: '2026-03-09',
      currencyCode: 'MMK',
      expectedTransactions: [makeTransaction('22222222-2222-2222-2222-222222222222', 'provider-1')],
      principal,
      provider: 'psp-sim',
      storeId: '66666666-6666-6666-6666-666666666666'
    });
    const second = await closeBatch.execute({
      businessDate: '2026-03-10',
      currencyCode: 'MMK',
      expectedTransactions: [makeTransaction('33333333-3333-3333-3333-333333333333', 'provider-2')],
      principal,
      provider: 'stripe',
      storeId: '66666666-6666-6666-6666-666666666666'
    });

    await fixture.reconciliation.updateBatch(
      {
        actualNetMinor: 5_000,
        batchId: first.id,
        status: 'matched'
      }
    );
    await fixture.reconciliation.updateBatch(
      {
        actualNetMinor: 4_000,
        batchId: second.id,
        discrepancyCount: 1,
        status: 'needs_review'
      }
    );

    expect(
      await getSummary.execute({
        dateFrom: '2026-03-09',
        dateTo: '2026-03-10',
        principal
      })
    ).toMatchObject({
      items: [
        { batchId: second.id },
        { batchId: first.id }
      ],
      totals: {
        batchCount: 2,
        matchedCount: 1,
        openDiscrepancyCount: 1
      }
    });
  });
});
