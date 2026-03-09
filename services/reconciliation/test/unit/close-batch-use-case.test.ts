import { describe, expect, it } from 'vitest';

import { CloseBatchUseCase } from '../../src/application/close-batch-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['reconciliation:write', 'reconciliation:read'],
  sub: 'user-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  tokenType: 'user' as const
};

const transactions = () => [
  {
    currencyCode: 'MMK',
    feeMinor: 0,
    grossMinor: 5_000,
    metadata: {},
    netMinor: 5_000,
    orderId: '22222222-2222-2222-2222-222222222222',
    paymentId: '33333333-3333-3333-3333-333333333333',
    providerPaymentId: 'provider-sale-1',
    transactionType: 'sale' as const
  },
  {
    currencyCode: 'MMK',
    feeMinor: 0,
    grossMinor: 500,
    metadata: {},
    netMinor: 500,
    orderId: '44444444-4444-4444-4444-444444444444',
    paymentId: '55555555-5555-5555-5555-555555555555',
    providerPaymentId: 'provider-refund-1',
    transactionType: 'refund' as const
  }
];

describe('CloseBatchUseCase', () => {
  it('creates a reconciliation batch and computes expected totals', async () => {
    const fixture = createUnitTestContext();
    const useCase = new CloseBatchUseCase(fixture.context);

    const batch = await useCase.execute({
      businessDate: '2026-03-09',
      currencyCode: 'mmk',
      expectedTransactions: transactions(),
      principal,
      provider: 'psp-sim',
      storeId: '66666666-6666-6666-6666-666666666666'
    });

    expect(batch.status).toBe('closed');
    expect(batch.expectedNetMinor).toBe(4_500);
    expect(batch.expectedTransactions).toHaveLength(2);
    expect(fixture.auditLogs.items).toHaveLength(1);
    expect(fixture.outbox.items[0]?.topic).toBe('reconciliation.batch.closed');
  });

  it('returns the existing batch when the close request is retried', async () => {
    const fixture = createUnitTestContext();
    const useCase = new CloseBatchUseCase(fixture.context);

    const first = await useCase.execute({
      businessDate: '2026-03-09',
      currencyCode: 'MMK',
      expectedTransactions: transactions(),
      principal,
      provider: 'psp-sim',
      storeId: '66666666-6666-6666-6666-666666666666'
    });

    const second = await useCase.execute({
      businessDate: '2026-03-09',
      currencyCode: 'MMK',
      expectedTransactions: transactions(),
      principal,
      provider: 'psp-sim',
      storeId: '66666666-6666-6666-6666-666666666666'
    });

    expect(second.id).toBe(first.id);
    expect(second.expectedTransactions).toHaveLength(2);
    expect(fixture.auditLogs.items).toHaveLength(1);
  });

  it('rejects duplicate expected transaction keys', async () => {
    const fixture = createUnitTestContext();
    const useCase = new CloseBatchUseCase(fixture.context);
    const duplicateTransactions = [...transactions(), { ...transactions()[0]! }];

    await expect(
      useCase.execute({
        businessDate: '2026-03-09',
        currencyCode: 'MMK',
        expectedTransactions: duplicateTransactions,
        principal,
        provider: 'psp-sim',
        storeId: '66666666-6666-6666-6666-666666666666'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects currency mismatches in expected transactions', async () => {
    const fixture = createUnitTestContext();
    const useCase = new CloseBatchUseCase(fixture.context);

    await expect(
      useCase.execute({
        businessDate: '2026-03-09',
        currencyCode: 'MMK',
        expectedTransactions: [{ ...transactions()[0]!, currencyCode: 'USD' }],
        principal,
        provider: 'psp-sim',
        storeId: '66666666-6666-6666-6666-666666666666'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
