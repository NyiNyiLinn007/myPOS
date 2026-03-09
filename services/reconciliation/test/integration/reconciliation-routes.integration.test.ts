import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';

import {
  resetDatabase,
  startIntegrationHarness,
  type IntegrationHarness
} from '../helpers/postgres-test-container';

describe('reconciliation service integration', () => {
  let harness: IntegrationHarness | undefined;
  let skipReason: string | undefined;

  beforeAll(async () => {
    try {
      harness = await startIntegrationHarness();
    } catch (error) {
      skipReason = error instanceof Error ? error.message : 'Container runtime unavailable';
    }
  }, 120_000);

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }
  });

  beforeEach(async () => {
    if (harness) {
      await resetDatabase(harness.pool);
    }
  });

  const devHeaders = {
    'x-dev-roles': 'tenant_admin,store_manager,service',
    'x-dev-scopes': 'reconciliation:write,reconciliation:read',
    'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
  };

  it('closes, imports, matches, and reads back a batch', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const batch = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        businessDate: '2026-03-09',
        currencyCode: 'MMK',
        expectedTransactions: [
          {
            currencyCode: 'MMK',
            feeMinor: 0,
            grossMinor: 5000,
            netMinor: 5000,
            orderId: '22222222-2222-2222-2222-222222222222',
            paymentId: '33333333-3333-3333-3333-333333333333',
            providerPaymentId: 'provider-sale-1',
            transactionType: 'sale'
          }
        ],
        provider: 'psp-sim',
        storeId: '66666666-6666-6666-6666-666666666666'
      },
      url: '/api/v1/reconciliation/batches'
    });

    const batchId = batch.json<{ id: string }>().id;

    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        entries: [
          {
            currencyCode: 'MMK',
            entryType: 'sale',
            externalSettlementId: 'settlement-sale-1',
            feeMinor: 0,
            grossMinor: 5000,
            netMinor: 5000,
            providerPaymentId: 'provider-sale-1',
            settledAt: '2026-03-09T12:00:00.000Z'
          }
        ],
        importKey: 'import-1'
      },
      url: `/api/v1/reconciliation/batches/${batchId}/imports`
    });

    const matched = await app.inject({
      headers: devHeaders,
      method: 'POST',
      url: `/api/v1/reconciliation/batches/${batchId}/match`
    });

    const fetched = await app.inject({
      headers: devHeaders,
      method: 'GET',
      url: `/api/v1/reconciliation/batches/${batchId}`
    });

    expect(matched.statusCode).toBe(200);
    expect(fetched.json<{ status: string }>().status).toBe('matched');

    await app.close();
    await context.database.close();
  });

  it('creates a discrepancy and resolves it through the API', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const batchId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          businessDate: '2026-03-09',
          currencyCode: 'MMK',
          expectedTransactions: [
            {
              currencyCode: 'MMK',
              feeMinor: 0,
              grossMinor: 5000,
              netMinor: 5000,
              orderId: '22222222-2222-2222-2222-222222222222',
              paymentId: '33333333-3333-3333-3333-333333333333',
              providerPaymentId: 'provider-sale-1',
              transactionType: 'sale'
            }
          ],
          provider: 'psp-sim',
          storeId: '66666666-6666-6666-6666-666666666666'
        },
        url: '/api/v1/reconciliation/batches'
      })
    ).json<{ id: string }>().id;

    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        entries: [
          {
            currencyCode: 'MMK',
            entryType: 'sale',
            externalSettlementId: 'settlement-sale-1',
            feeMinor: 0,
            grossMinor: 4500,
            netMinor: 4500,
            providerPaymentId: 'provider-sale-1',
            settledAt: '2026-03-09T12:00:00.000Z'
          }
        ],
        importKey: 'import-1'
      },
      url: `/api/v1/reconciliation/batches/${batchId}/imports`
    });

    const matched = await app.inject({
      headers: devHeaders,
      method: 'POST',
      url: `/api/v1/reconciliation/batches/${batchId}/match`
    });

    const discrepancyId = matched.json<{ discrepancies: Array<{ id: string }> }>().discrepancies[0]?.id;

    const resolved = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        note: 'Variance accepted',
        resolution: 'resolved'
      },
      url: `/api/v1/reconciliation/batches/${batchId}/discrepancies/${discrepancyId}/resolve`
    });

    expect(resolved.statusCode).toBe(200);
    expect(resolved.json<{ discrepancyCount: number; status: string }>().status).toBe('matched');

    await app.close();
    await context.database.close();
  });

  it('returns reconciliation summary rows for the requested date range', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    for (const businessDate of ['2026-03-09', '2026-03-10']) {
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          businessDate,
          currencyCode: 'MMK',
          expectedTransactions: [
            {
              currencyCode: 'MMK',
              feeMinor: 0,
              grossMinor: 5000,
              netMinor: 5000,
              orderId: businessDate === '2026-03-09'
                ? '22222222-2222-2222-2222-222222222222'
                : '77777777-7777-7777-7777-777777777777',
              paymentId: businessDate === '2026-03-09'
                ? '33333333-3333-3333-3333-333333333333'
                : '88888888-8888-8888-8888-888888888888',
              providerPaymentId: `provider-${businessDate}`,
              transactionType: 'sale'
            }
          ],
          provider: 'psp-sim',
          storeId: '66666666-6666-6666-6666-666666666666'
        },
        url: '/api/v1/reconciliation/batches'
      });
    }

    const summary = await app.inject({
      headers: devHeaders,
      method: 'GET',
      url: '/api/v1/reports/reconciliation-summary?dateFrom=2026-03-09&dateTo=2026-03-10'
    });

    expect(summary.statusCode).toBe(200);
    expect(summary.json<{ items: unknown[]; totals: { batchCount: number } }>().totals.batchCount).toBe(2);

    await app.close();
    await context.database.close();
  });
});
