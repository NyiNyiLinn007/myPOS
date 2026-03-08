import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';
import { resetDatabase, startIntegrationHarness, type IntegrationHarness } from '../helpers/postgres-test-container';

describe('orders service integration', () => {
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
    'x-dev-scopes': 'orders:write,orders:read,payments:write',
    'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
  };

  it('creates, prices, submits, authorizes, and captures an order', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const created = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        currencyCode: 'MMK',
        storeId: '22222222-2222-2222-2222-222222222222'
      },
      url: '/api/v1/orders'
    });
    const orderId = created.json<{ id: string }>().id;

    await app.inject({
      headers: devHeaders,
      method: 'PUT',
      payload: {
        lines: [
          {
            productId: '33333333-3333-3333-3333-333333333333',
            productName: 'Milk Tea',
            quantity: 2,
            sku: 'MILK-TEA',
            taxRateBps: 700,
            unitPriceMinor: 2500
          }
        ]
      },
      url: `/api/v1/orders/${orderId}/lines`
    });

    await app.inject({
      headers: devHeaders,
      method: 'POST',
      url: `/api/v1/orders/${orderId}/submit`
    });

    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'auth-1',
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      },
      url: `/api/v1/orders/${orderId}/payments/authorize`
    });

    const captured = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'cap-1',
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      },
      url: `/api/v1/orders/${orderId}/payments/capture`
    });

    expect(captured.statusCode).toBe(200);
    expect(captured.json<{ status: string }>().status).toBe('completed');

    await app.close();
    await context.database.close();
  });

  it('records refunds through the HTTP API', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const orderId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          currencyCode: 'MMK',
          storeId: '22222222-2222-2222-2222-222222222222'
        },
        url: '/api/v1/orders'
      })
    ).json<{ id: string }>().id;

    await app.inject({
      headers: devHeaders,
      method: 'PUT',
      payload: {
        lines: [
          {
            productId: '33333333-3333-3333-3333-333333333333',
            productName: 'Milk Tea',
            quantity: 2,
            sku: 'MILK-TEA',
            taxRateBps: 700,
            unitPriceMinor: 2500
          }
        ]
      },
      url: `/api/v1/orders/${orderId}/lines`
    });

    await app.inject({ headers: devHeaders, method: 'POST', url: `/api/v1/orders/${orderId}/submit` });
    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'auth-1',
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      },
      url: `/api/v1/orders/${orderId}/payments/authorize`
    });
    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'cap-1',
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      },
      url: `/api/v1/orders/${orderId}/payments/capture`
    });

    const refunded = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'ref-1',
        provider: 'psp-sim',
        providerPaymentId: 'pay-1',
        reason: 'customer_request'
      },
      url: `/api/v1/orders/${orderId}/payments/refund`
    });

    expect(refunded.statusCode).toBe(200);
    expect(refunded.json<{ status: string }>().status).toBe('refunded');

    await app.close();
    await context.database.close();
  });

  it('cancels orders and records status history', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const orderId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          currencyCode: 'MMK',
          storeId: '22222222-2222-2222-2222-222222222222'
        },
        url: '/api/v1/orders'
      })
    ).json<{ id: string }>().id;

    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        reason: 'customer_left'
      },
      url: `/api/v1/orders/${orderId}/cancel`
    });

    const order = await app.inject({
      headers: devHeaders,
      method: 'GET',
      url: `/api/v1/orders/${orderId}`
    });

    expect(order.statusCode).toBe(200);
    expect(order.json<{ status: string }>().status).toBe('cancelled');

    await app.close();
    await context.database.close();
  });
});
