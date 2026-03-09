import { describe, expect, it } from 'vitest';

import { CloseBatchUseCase } from '../../src/application/close-batch-use-case';
import { ResolveDiscrepancyUseCase } from '../../src/application/resolve-discrepancy-use-case';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['reconciliation:write', 'reconciliation:read'],
  sub: 'user-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  tokenType: 'user' as const
};

describe('ResolveDiscrepancyUseCase', () => {
  it('resolves the last open discrepancy and marks the batch matched', async () => {
    const fixture = createUnitTestContext();
    const closeBatch = new CloseBatchUseCase(fixture.context);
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
        }
      ],
      principal,
      provider: 'psp-sim',
      storeId: '66666666-6666-6666-6666-666666666666'
    });

    const discrepancy = (
      await fixture.reconciliation.createDiscrepancies(
        batch.id,
        [
          {
            actualNetMinor: null,
            currencyCode: 'MMK',
            detail: 'Missing settlement.',
            expectedNetMinor: 5_000,
            metadata: {},
            paymentId: '33333333-3333-3333-3333-333333333333',
            providerPaymentId: 'provider-sale-1',
            type: 'missing_settlement'
          }
        ]
      )
    )[0]!;

    await fixture.reconciliation.updateBatch(
      {
        batchId: batch.id,
        discrepancyCount: 1,
        status: 'needs_review'
      }
    );

    const useCase = new ResolveDiscrepancyUseCase(fixture.context);
    const result = await useCase.execute({
      batchId: batch.id,
      discrepancyId: discrepancy.id,
      note: 'Confirmed manual settlement.',
      principal,
      resolution: 'resolved'
    });

    expect(result.status).toBe('matched');
    expect(result.discrepancyCount).toBe(0);
    expect(result.discrepancies[0]?.status).toBe('resolved');
  });

  it('is idempotent when the discrepancy was already resolved', async () => {
    const fixture = createUnitTestContext();
    const closeBatch = new CloseBatchUseCase(fixture.context);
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
        }
      ],
      principal,
      provider: 'psp-sim',
      storeId: '66666666-6666-6666-6666-666666666666'
    });

    const discrepancy = (
      await fixture.reconciliation.createDiscrepancies(
        batch.id,
        [
          {
            actualNetMinor: null,
            currencyCode: 'MMK',
            detail: 'Missing settlement.',
            expectedNetMinor: 5_000,
            metadata: {},
            paymentId: '33333333-3333-3333-3333-333333333333',
            providerPaymentId: 'provider-sale-1',
            type: 'missing_settlement'
          }
        ]
      )
    )[0]!;

    await fixture.reconciliation.updateBatch(
      {
        batchId: batch.id,
        discrepancyCount: 1,
        status: 'needs_review'
      }
    );

    const useCase = new ResolveDiscrepancyUseCase(fixture.context);
    await useCase.execute({
      batchId: batch.id,
      discrepancyId: discrepancy.id,
      principal,
      resolution: 'ignored'
    });

    await expect(
      useCase.execute({
        batchId: batch.id,
        discrepancyId: discrepancy.id,
        principal,
        resolution: 'ignored'
      })
    ).resolves.toMatchObject({
      discrepancyCount: 0,
      status: 'matched'
    });
  });
});
