import Fastify from 'fastify';
import formbody from '@fastify/formbody';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { StripeProvider } from '../../src/infra/providers/stripe-provider';
import { buildWebhookSignatureHeader } from '../../src/infra/providers/webhook-signing';

import { createTestConfig } from '../helpers/base-config';

describe('StripeProvider', () => {
  const app = Fastify({ logger: false });
  let baseUrl = '';

  beforeAll(async () => {
    await app.register(formbody);
    app.post('/v1/payment_intents', async () => ({
      amount: 5_350,
      id: 'pi_test_123',
      status: 'requires_capture'
    }));
    app.post('/v1/payment_intents/:paymentIntentId/capture', async () => ({
      amount: 5_350,
      amount_received: 5_350,
      id: 'pi_test_123',
      status: 'succeeded'
    }));
    app.post('/v1/refunds', async () => ({
      amount: 1_000,
      id: 're_test_123',
      payment_intent: 'pi_test_123',
      status: 'succeeded'
    }));
    app.post('/v1/payment_intents/:paymentIntentId/cancel', async () => ({
      id: 'pi_test_123',
      status: 'canceled'
    }));

    await app.listen({ host: '127.0.0.1', port: 0 });
    const address = app.server.address();

    if (!address || typeof address === 'string') {
      throw new Error('Stripe stub address could not be resolved.');
    }

    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await app.close();
  });

  it('maps stripe authorize/capture/refund/void responses into provider results', async () => {
    const provider = new StripeProvider(
      createTestConfig({
        stripeApiBaseUrl: baseUrl
      })
    );

    const authorized = await provider.authorize({
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-1',
      metadata: {},
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: {
        cardBrand: 'Visa',
        cardLast4: '4242',
        customerReference: null,
        expMonth: 12,
        expYear: 2030,
        provider: 'stripe',
        providerToken: 'pm_test_123',
        reusable: true
      }
    });

    const captured = await provider.capture({
      amountMinor: 5_350,
      currencyCode: 'MMK',
      idempotencyKey: 'cap-1',
      metadata: {},
      providerPaymentId: authorized.providerPaymentId
    });

    const refunded = await provider.refund({
      amountMinor: 1_000,
      currencyCode: 'MMK',
      idempotencyKey: 'ref-1',
      metadata: {},
      providerPaymentId: authorized.providerPaymentId
    });

    const voided = await provider.void({
      idempotencyKey: 'void-1',
      metadata: {},
      providerPaymentId: authorized.providerPaymentId
    });

    expect(authorized.status).toBe('authorized');
    expect(captured.status).toBe('captured');
    expect(refunded.status).toBe('refunded');
    expect(voided.status).toBe('voided');
  });

  it('validates token references and verifies stripe-style webhooks', async () => {
    const provider = new StripeProvider(
      createTestConfig({
        stripeApiBaseUrl: baseUrl
      })
    );
    const payload = JSON.stringify({
      data: {
        object: {
          amount_received: 5_350,
          id: 'pi_test_123'
        }
      },
      id: 'evt_123',
      type: 'payment_intent.succeeded'
    });

    await expect(
      provider.registerTokenReference({
        providerToken: 'pm_test_123'
      })
    ).resolves.toMatchObject({
      provider: 'stripe',
      reusable: true
    });

    await expect(
      provider.parseWebhook({
        headers: {
          'stripe-signature': buildWebhookSignatureHeader('whsec_test_secret', payload)
        },
        payload
      })
    ).resolves.toMatchObject({
      deliveryId: 'evt_123',
      eventType: 'payment.captured',
      providerPaymentId: 'pi_test_123'
    });
  });
});
