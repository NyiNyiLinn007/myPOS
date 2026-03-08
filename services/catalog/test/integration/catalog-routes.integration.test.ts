import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';
import { resetDatabase, startIntegrationHarness, type IntegrationHarness } from '../helpers/postgres-test-container';

describe('catalog service integration', () => {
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
    'x-dev-roles': 'tenant_admin,store_manager',
    'x-dev-scopes': 'catalog:write,catalog:read,inventory:write,inventory:read',
    'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
  };

  it('creates store, tax rate, product, and search result', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const storeResponse = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: { code: 'FRONT', name: 'Front Register' },
      url: '/api/v1/catalog/stores'
    });
    const storeId = storeResponse.json<{ id: string }>().id;

    const taxRateResponse = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        code: 'VAT7',
        inclusive: false,
        name: 'VAT 7%',
        rateBps: 700
      },
      url: '/api/v1/catalog/tax-rates'
    });
    const taxRateId = taxRateResponse.json<{ id: string }>().id;

    const productResponse = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        initialStock: {
          quantity: 10,
          storeId
        },
        name: 'Milk Tea',
        prices: [{ amountMinor: 2500, currencyCode: 'MMK', storeId }],
        sku: 'MILK-TEA',
        taxRateId,
        unitOfMeasure: 'cup'
      },
      url: '/api/v1/catalog/products'
    });

    expect(productResponse.statusCode).toBe(201);

    const searchResponse = await app.inject({
      headers: {
        ...devHeaders,
        'x-dev-roles': 'cashier'
      },
      method: 'GET',
      url: `/api/v1/catalog/products/search?q=milk&storeId=${storeId}&currencyCode=MMK`
    });

    expect(searchResponse.statusCode).toBe(200);
    expect(searchResponse.json<Array<{ name: string }>>()).toHaveLength(1);

    await app.close();
    await context.database.close();
  });

  it('adjusts inventory and returns availability', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const storeId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: { code: 'FRONT', name: 'Front Register' },
        url: '/api/v1/catalog/stores'
      })
    ).json<{ id: string }>().id;

    const taxRateId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          code: 'VAT7',
          inclusive: false,
          name: 'VAT 7%',
          rateBps: 700
        },
        url: '/api/v1/catalog/tax-rates'
      })
    ).json<{ id: string }>().id;

    const productId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          name: 'Milk Tea',
          prices: [{ amountMinor: 2500, currencyCode: 'MMK', storeId }],
          sku: 'MILK-TEA',
          taxRateId,
          unitOfMeasure: 'cup'
        },
        url: '/api/v1/catalog/products'
      })
    ).json<{ id: string }>().id;

    const adjustmentResponse = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        productId,
        quantityDelta: 5,
        reason: 'restock',
        storeId
      },
      url: '/api/v1/inventory/adjustments'
    });

    expect(adjustmentResponse.statusCode).toBe(200);
    expect(adjustmentResponse.json<{ onHandQty: number }>().onHandQty).toBe(5);

    await app.close();
    await context.database.close();
  });

  it('reserves and commits inventory', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const storeId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: { code: 'FRONT', name: 'Front Register' },
        url: '/api/v1/catalog/stores'
      })
    ).json<{ id: string }>().id;

    const taxRateId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          code: 'VAT7',
          inclusive: false,
          name: 'VAT 7%',
          rateBps: 700
        },
        url: '/api/v1/catalog/tax-rates'
      })
    ).json<{ id: string }>().id;

    const productId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          initialStock: {
            quantity: 10,
            storeId
          },
          name: 'Milk Tea',
          prices: [{ amountMinor: 2500, currencyCode: 'MMK', storeId }],
          sku: 'MILK-TEA',
          taxRateId,
          unitOfMeasure: 'cup'
        },
        url: '/api/v1/catalog/products'
      })
    ).json<{ id: string }>().id;

    const reserveResponse = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        productId,
        quantity: 3,
        reservationKey: 'order-1-line-1',
        storeId
      },
      url: '/api/v1/inventory/reservations'
    });

    expect(reserveResponse.statusCode).toBe(200);

    const commitResponse = await app.inject({
      headers: devHeaders,
      method: 'POST',
      url: '/api/v1/inventory/reservations/order-1-line-1/commit'
    });

    expect(commitResponse.statusCode).toBe(200);
    expect(commitResponse.json<{ availability: { onHandQty: number } }>().availability.onHandQty).toBe(7);

    await app.close();
    await context.database.close();
  });
});
