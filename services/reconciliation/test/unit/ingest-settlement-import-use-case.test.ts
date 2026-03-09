import { describe, expect, it } from 'vitest';

import { CloseBatchUseCase } from '../../src/application/close-batch-use-case';
import { IngestSettlementImportUseCase } from '../../src/application/ingest-settlement-import-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['reconciliation:write', 'reconciliation:read'],
  sub: 'user-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  tokenType: 'user' as const
};

const createClosedBatch = async () => {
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

  return { batch, fixture };
};

describe('IngestSettlementImportUseCase', () => {
  it('imports settlement lines and records an outbox event', async () => {
    const { batch, fixture } = await createClosedBatch();
    const useCase = new IngestSettlementImportUseCase(fixture.context);

    const result = await useCase.execute({
      batchId: batch.id,
      entries: [
        {
          currencyCode: 'MMK',
          entryType: 'sale',
          externalSettlementId: 'settlement-1',
          feeMinor: 0,
          grossMinor: 5_000,
          metadata: {},
          netMinor: 5_000,
          providerPaymentId: 'provider-sale-1',
          settledAt: new Date('2026-03-09T12:00:00.000Z')
        }
      ],
      importKey: 'import-1',
      principal
    });

    expect(result.duplicated).toBe(false);
    expect(result.importedCount).toBe(1);
    expect(fixture.auditLogs.items.at(-1)?.action).toBe('reconciliation.settlement_imported');
    expect(fixture.outbox.items.at(-1)?.topic).toBe('reconciliation.settlement.imported');
  });

  it('returns idempotent results for duplicate import keys', async () => {
    const { batch, fixture } = await createClosedBatch();
    const useCase = new IngestSettlementImportUseCase(fixture.context);

    await useCase.execute({
      batchId: batch.id,
      entries: [
        {
          currencyCode: 'MMK',
          entryType: 'sale',
          externalSettlementId: 'settlement-1',
          feeMinor: 0,
          grossMinor: 5_000,
          metadata: {},
          netMinor: 5_000,
          providerPaymentId: 'provider-sale-1',
          settledAt: new Date('2026-03-09T12:00:00.000Z')
        }
      ],
      importKey: 'import-1',
      principal
    });

    await expect(
      useCase.execute({
        batchId: batch.id,
        entries: [
          {
            currencyCode: 'MMK',
            entryType: 'sale',
            externalSettlementId: 'settlement-2',
            feeMinor: 0,
            grossMinor: 5_000,
            metadata: {},
            netMinor: 5_000,
            providerPaymentId: 'provider-sale-1',
            settledAt: new Date('2026-03-09T12:00:00.000Z')
          }
        ],
        importKey: 'import-1',
        principal
      })
    ).resolves.toMatchObject({
      duplicated: true,
      importedCount: 1
    });
  });

  it('rejects settlement entries that require a provider payment id', async () => {
    const { batch, fixture } = await createClosedBatch();
    const useCase = new IngestSettlementImportUseCase(fixture.context);

    await expect(
      useCase.execute({
        batchId: batch.id,
        entries: [
          {
            currencyCode: 'MMK',
            entryType: 'sale',
            externalSettlementId: 'settlement-1',
            feeMinor: 0,
            grossMinor: 5_000,
            metadata: {},
            netMinor: 5_000,
            providerPaymentId: null,
            settledAt: new Date('2026-03-09T12:00:00.000Z')
          }
        ],
        importKey: 'import-1',
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
