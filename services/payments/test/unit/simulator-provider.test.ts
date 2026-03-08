import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { SimulatorProvider } from '../../src/infra/providers/simulator-provider';

import { createTestConfig } from '../helpers/base-config';
import {
  startSimulatorStubServer,
  type SimulatorStubServer
} from '../helpers/simulator-stub-server';

describe('SimulatorProvider', () => {
  let stub: SimulatorStubServer;

  beforeAll(async () => {
    stub = await startSimulatorStubServer();
  });

  afterAll(async () => {
    await stub.stop();
  });

  it('authorizes, captures, refunds, and voids through the simulator API', async () => {
    const provider = new SimulatorProvider(
      createTestConfig({
        simulatorBaseUrl: stub.baseUrl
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
        cardBrand: 'SIMULATED',
        cardLast4: '4242',
        customerReference: null,
        expMonth: 12,
        expYear: 2030,
        provider: 'psp-sim',
        providerToken: 'sim_tok_123',
        reusable: true
      }
    });

    const captured = await provider.capture({
      amountMinor: 1_000,
      currencyCode: 'MMK',
      idempotencyKey: 'cap-1',
      metadata: {},
      providerPaymentId: authorized.providerPaymentId
    });

    const refunded = await provider.refund({
      amountMinor: 500,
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

  it('verifies simulator webhook signatures and normalizes payloads', async () => {
    const provider = new SimulatorProvider(
      createTestConfig({
        simulatorBaseUrl: stub.baseUrl
      })
    );
    const signed = stub.signWebhook({
      amountMinor: 5_350,
      deliveryId: 'delivery-1',
      providerPaymentId: 'simpay_1',
      type: 'payment.captured'
    });

    await expect(
      provider.parseWebhook({
        headers: {
          'x-simulator-signature': signed.signature
        },
        payload: signed.body
      })
    ).resolves.toMatchObject({
      deliveryId: 'delivery-1',
      eventType: 'payment.captured'
    });
  });
});
