import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';

import { startCallbackServer, type CallbackServer } from '../helpers/callback-server';
import {
  resetDatabase,
  startIntegrationHarness,
  type IntegrationHarness
} from '../helpers/postgres-test-container';

describe('psp simulator integration', () => {
  let harness: IntegrationHarness | undefined;
  let callbackServer: CallbackServer | undefined;
  let skipReason: string | undefined;

  beforeAll(async () => {
    try {
      callbackServer = await startCallbackServer();
      harness = await startIntegrationHarness();
    } catch (error) {
      skipReason = error instanceof Error ? error.message : 'Container runtime unavailable';
    }
  }, 120_000);

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }

    if (callbackServer) {
      await callbackServer.stop();
    }
  });

  beforeEach(async () => {
    if (harness) {
      await resetDatabase(harness.pool);
    }
  });

  const authHeaders = {
    'x-api-key': 'sim-api-key',
    'x-caller-id': 'payments-service'
  };

  it('authorizes, captures, and retrieves a simulated payment', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const authorized = await app.inject({
      headers: authHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        captureMode: 'manual',
        currencyCode: 'MMK',
        idempotencyKey: 'auth-1',
        orderId: '11111111-1111-1111-1111-111111111111',
        paymentToken: 'sim_tok_123'
      },
      url: '/api/v1/payments/authorize'
    });

    const providerPaymentId = authorized.json<{ providerPaymentId: string }>().providerPaymentId;

    const captured = await app.inject({
      headers: authHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'cap-1'
      },
      url: `/api/v1/payments/${providerPaymentId}/capture`
    });

    const payment = await app.inject({
      headers: authHeaders,
      method: 'GET',
      url: `/api/v1/payments/${providerPaymentId}`
    });

    expect(captured.statusCode).toBe(200);
    expect(payment.json<{ status: string }>().status).toBe('captured');

    await app.close();
    await context.database.close();
  });

  it('refunds captured payments and voids uncaptured authorizations', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const capturedPaymentId = (
      await app.inject({
        headers: authHeaders,
        method: 'POST',
        payload: {
          amountMinor: 5350,
          captureMode: 'manual',
          currencyCode: 'MMK',
          idempotencyKey: 'auth-1',
          orderId: '11111111-1111-1111-1111-111111111111',
          paymentToken: 'sim_tok_123'
        },
        url: '/api/v1/payments/authorize'
      })
    ).json<{ providerPaymentId: string }>().providerPaymentId;

    await app.inject({
      headers: authHeaders,
      method: 'POST',
      payload: {
        amountMinor: 5350,
        idempotencyKey: 'cap-1'
      },
      url: `/api/v1/payments/${capturedPaymentId}/capture`
    });

    const refunded = await app.inject({
      headers: authHeaders,
      method: 'POST',
      payload: {
        amountMinor: 1000,
        idempotencyKey: 'ref-1'
      },
      url: `/api/v1/payments/${capturedPaymentId}/refunds`
    });

    const voidablePaymentId = (
      await app.inject({
        headers: authHeaders,
        method: 'POST',
        payload: {
          amountMinor: 5350,
          captureMode: 'manual',
          currencyCode: 'MMK',
          idempotencyKey: 'auth-2',
          orderId: '22222222-2222-2222-2222-222222222222',
          paymentToken: 'sim_tok_456'
        },
        url: '/api/v1/payments/authorize'
      })
    ).json<{ providerPaymentId: string }>().providerPaymentId;

    const voided = await app.inject({
      headers: authHeaders,
      method: 'POST',
      payload: {
        idempotencyKey: 'void-1'
      },
      url: `/api/v1/payments/${voidablePaymentId}/void`
    });

    expect(refunded.statusCode).toBe(200);
    expect(voided.json<{ status: string }>().status).toBe('voided');

    await app.close();
    await context.database.close();
  });

  it('dispatches signed webhook callbacks', async (testContext) => {
    if (!harness || !callbackServer) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const providerPaymentId = (
      await app.inject({
        headers: authHeaders,
        method: 'POST',
        payload: {
          amountMinor: 5350,
          captureMode: 'manual',
          currencyCode: 'MMK',
          idempotencyKey: 'auth-1',
          orderId: '11111111-1111-1111-1111-111111111111',
          paymentToken: 'sim_tok_123'
        },
        url: '/api/v1/payments/authorize'
      })
    ).json<{ providerPaymentId: string }>().providerPaymentId;

    const dispatched = await app.inject({
      headers: authHeaders,
      method: 'POST',
      payload: {
        callbackUrl: callbackServer.url,
        type: 'chargeback.created'
      },
      url: `/api/v1/payments/${providerPaymentId}/webhooks`
    });

    expect(dispatched.statusCode).toBe(202);
    expect(callbackServer.received[0]?.headers['x-simulator-signature']).toBeDefined();

    await app.close();
    await context.database.close();
  });
});
