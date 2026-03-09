import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
import { DispatchWebhookUseCase } from '../../src/application/dispatch-webhook-use-case';
import { GetPaymentUseCase } from '../../src/application/get-payment-use-case';
import { DomainError } from '../../src/domain/errors';

import { startCallbackServer, type CallbackServer } from '../helpers/callback-server';
import { createUnitTestContext } from '../helpers/fakes';

describe('GetPaymentUseCase and DispatchWebhookUseCase', () => {
  let callbackServer: CallbackServer;

  beforeAll(async () => {
    callbackServer = await startCallbackServer();
  });

  afterAll(async () => {
    await callbackServer.stop();
  });

  it('fetches stored simulated payments', async () => {
    const fixture = createUnitTestContext();
    const authorize = new AuthorizePaymentUseCase(fixture.context);
    const getPayment = new GetPaymentUseCase(fixture.context);
    const payment = await authorize.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-1',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: 'sim_tok_123'
    });

    expect(
      await getPayment.execute({
        providerPaymentId: payment.providerPaymentId
      })
    ).toMatchObject({
      providerPaymentId: payment.providerPaymentId
    });
  });

  it('rejects unknown payment lookups', async () => {
    const fixture = createUnitTestContext();
    const getPayment = new GetPaymentUseCase(fixture.context);

    await expect(
      getPayment.execute({
        providerPaymentId: 'missing'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('dispatches signed webhooks and records callback delivery', async () => {
    const fixture = createUnitTestContext();
    const authorize = new AuthorizePaymentUseCase(fixture.context);
    const dispatch = new DispatchWebhookUseCase(fixture.context);
    const payment = await authorize.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-1',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: 'sim_tok_123'
    });

    const result = await dispatch.execute({
      actorId: 'payments-service',
      callbackUrl: callbackServer.url,
      providerPaymentId: payment.providerPaymentId,
      webhookType: 'chargeback.created'
    });

    expect(result.callbackStatusCode).toBe(202);
    expect(callbackServer.received[0]?.headers['x-simulator-signature']).toBeDefined();
  });

  it('rejects webhook dispatches for unknown payments', async () => {
    const fixture = createUnitTestContext();
    const dispatch = new DispatchWebhookUseCase(fixture.context);

    await expect(
      dispatch.execute({
        actorId: 'payments-service',
        providerPaymentId: 'missing',
        webhookType: 'payment.captured'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('queues webhook deliveries when no callback url is provided', async () => {
    const fixture = createUnitTestContext();
    const authorize = new AuthorizePaymentUseCase(fixture.context);
    const dispatch = new DispatchWebhookUseCase(fixture.context);
    const payment = await authorize.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-queued',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: 'sim_tok_123'
    });

    await expect(
      dispatch.execute({
        actorId: 'payments-service',
        amountMinor: 500,
        outcome: 'lost',
        providerPaymentId: payment.providerPaymentId,
        totalRefundedMinor: 500,
        webhookType: 'chargeback.closed'
      })
    ).resolves.toMatchObject({
      callbackStatusCode: null,
      payload: {
        amountMinor: 500,
        outcome: 'lost',
        totalRefundedMinor: 500,
        type: 'chargeback.closed'
      }
    });

    expect(fixture.outbox.items).toHaveLength(2);
    expect(fixture.simulator.deliveries.size).toBe(1);
  });
});
