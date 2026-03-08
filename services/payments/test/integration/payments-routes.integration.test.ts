import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';

import {
  resetDatabase,
  startIntegrationHarness,
  type IntegrationHarness
} from '../helpers/postgres-test-container';
import {
  startSimulatorStubServer,
  type SimulatorStubServer
} from '../helpers/simulator-stub-server';

describe('payments service integration', () => {
  let harness: IntegrationHarness | undefined;
  let simulator: SimulatorStubServer | undefined;
  let skipReason: string | undefined;

  beforeAll(async () => {
    try {
      simulator = await startSimulatorStubServer();
      harness = await startIntegrationHarness({
        simulatorBaseUrl: simulator.baseUrl
      });
    } catch (error) {
      skipReason = error instanceof Error ? error.message : 'Container runtime unavailable';
    }
  }, 120_000);

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }

    if (simulator) {
      await simulator.stop();
    }
  });

  beforeEach(async () => {
    if (harness) {
      await resetDatabase(harness.pool);
    }
  });

  const devHeaders = {
    'x-dev-roles': 'tenant_admin,store_manager,service',
    'x-dev-scopes': 'payments:write,payments:read',
    'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
  };

  it('registers a token, authorizes a payment, captures it, and reads it back', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const token = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        provider: 'psp-sim',
        providerToken: 'sim_tok_123'
      },
      url: '/api/v1/payment-tokens'
    });

    const payment = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        captureMode: 'manual',
        currencyCode: 'MMK',
        idempotencyKey: 'auth-1',
        orderId: '11111111-1111-1111-1111-111111111111',
        paymentTokenId: token.json<{ id: string }>().id,
        provider: 'psp-sim',
        storeId: '22222222-2222-2222-2222-222222222222'
      },
      url: '/api/v1/payments/authorizations'
    });

    const paymentId = payment.json<{ id: string }>().id;

    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'cap-1'
      },
      url: `/api/v1/payments/${paymentId}/capture`
    });

    const fetched = await app.inject({
      headers: devHeaders,
      method: 'GET',
      url: `/api/v1/payments/${paymentId}`
    });

    expect(fetched.statusCode).toBe(200);
    expect(fetched.json<{ status: string; capturedMinor: number }>().status).toBe('captured');
    expect(fetched.json<{ status: string; capturedMinor: number }>().capturedMinor).toBe(5350);

    await app.close();
    await context.database.close();
  });

  it('processes refunds and persists the new aggregate state', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const tokenId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          provider: 'psp-sim',
          providerToken: 'sim_tok_123'
        },
        url: '/api/v1/payment-tokens'
      })
    ).json<{ id: string }>().id;

    const paymentId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          amountMinor: 5350,
          captureMode: 'manual',
          currencyCode: 'MMK',
          idempotencyKey: 'auth-1',
          orderId: '11111111-1111-1111-1111-111111111111',
          paymentTokenId: tokenId,
          provider: 'psp-sim',
          storeId: '22222222-2222-2222-2222-222222222222'
        },
        url: '/api/v1/payments/authorizations'
      })
    ).json<{ id: string }>().id;

    await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'cap-1'
      },
      url: `/api/v1/payments/${paymentId}/capture`
    });

    const refunded = await app.inject({
      headers: devHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'ref-1',
        reason: 'customer_request'
      },
      url: `/api/v1/payments/${paymentId}/refunds`
    });

    expect(refunded.statusCode).toBe(200);
    expect(refunded.json<{ status: string }>().status).toBe('refunded');

    await app.close();
    await context.database.close();
  });

  it('accepts verified webhook events and marks chargebacks pending', async (testContext) => {
    if (!harness || !simulator) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const tokenId = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          provider: 'psp-sim',
          providerToken: 'sim_tok_123'
        },
        url: '/api/v1/payment-tokens'
      })
    ).json<{ id: string }>().id;

    const payment = (
      await app.inject({
        headers: devHeaders,
        method: 'POST',
        payload: {
          amountMinor: 5350,
          captureMode: 'manual',
          currencyCode: 'MMK',
          idempotencyKey: 'auth-1',
          orderId: '11111111-1111-1111-1111-111111111111',
          paymentTokenId: tokenId,
          provider: 'psp-sim',
          storeId: '22222222-2222-2222-2222-222222222222'
        },
        url: '/api/v1/payments/authorizations'
      })
    ).json<{ id: string; providerPaymentId: string }>();

    const signed = simulator.signWebhook({
      deliveryId: 'delivery-1',
      providerPaymentId: payment.providerPaymentId,
      type: 'chargeback.created'
    });

    const webhookResponse = await app.inject({
      headers: {
        'content-type': 'application/json',
        'x-simulator-signature': signed.signature
      },
      method: 'POST',
      payload: JSON.parse(signed.body),
      url: '/api/v1/payments/webhooks/psp-sim'
    });

    const fetched = await app.inject({
      headers: devHeaders,
      method: 'GET',
      url: `/api/v1/payments/${payment.id}`
    });

    expect(webhookResponse.statusCode).toBe(202);
    expect(fetched.json<{ status: string }>().status).toBe('chargeback_pending');

    await app.close();
    await context.database.close();
  });
});
