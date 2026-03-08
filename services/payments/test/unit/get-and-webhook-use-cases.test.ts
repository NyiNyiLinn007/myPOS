import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
import { CapturePaymentUseCase } from '../../src/application/capture-payment-use-case';
import { GetPaymentUseCase } from '../../src/application/get-payment-use-case';
import { HandleWebhookUseCase } from '../../src/application/handle-webhook-use-case';
import { RegisterPaymentTokenUseCase } from '../../src/application/register-payment-token-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['service'],
  scopes: ['payments:write', 'payments:read'],
  sub: 'payments-service',
  tenantId: 'tenant-1',
  tokenType: 'service' as const
};

const createCapturedPayment = async () => {
  const fixture = createUnitTestContext();
  const registerToken = new RegisterPaymentTokenUseCase(fixture.context);
  const authorizePayment = new AuthorizePaymentUseCase(fixture.context);
  const capturePayment = new CapturePaymentUseCase(fixture.context);
  const token = await registerToken.execute({
    principal,
    provider: 'psp-sim',
    providerToken: 'sim_tok_123'
  });
  const payment = await authorizePayment.execute({
    amountMinor: 5_350,
    captureMode: 'manual',
    currencyCode: 'MMK',
    idempotencyKey: 'auth-1',
    orderId: '11111111-1111-1111-1111-111111111111',
    paymentTokenId: token.id,
    principal,
    provider: 'psp-sim',
    storeId: '22222222-2222-2222-2222-222222222222'
  });

  await capturePayment.execute({
    amountMinor: 5_350,
    idempotencyKey: 'cap-1',
    paymentId: payment.id,
    principal
  });

  return { fixture, paymentId: payment.id };
};

describe('GetPaymentUseCase and HandleWebhookUseCase', () => {
  it('fetches payment details and rejects missing payments', async () => {
    const { fixture, paymentId } = await createCapturedPayment();
    const useCase = new GetPaymentUseCase(fixture.context);

    const payment = await useCase.execute({
      paymentId,
      principal
    });

    expect(payment.operations).toHaveLength(2);

    await expect(
      useCase.execute({
        paymentId: 'missing-payment',
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('processes webhooks, deduplicates deliveries, and updates chargeback state', async () => {
    const { fixture, paymentId } = await createCapturedPayment();
    const useCase = new HandleWebhookUseCase(fixture.context);
    const payment = fixture.payments.payments.get(paymentId)!;

    fixture.simulatorProvider.webhookEvent = {
      amountMinor: 0,
      chargebackOutcome: null,
      deliveryId: 'delivery-1',
      eventType: 'chargeback.created',
      payload: { providerPaymentId: payment.providerPaymentId },
      providerPaymentId: payment.providerPaymentId,
      totalRefundedMinor: null
    };

    const first = await useCase.execute({
      headers: {},
      payload: JSON.stringify({}),
      provider: 'psp-sim'
    });

    const second = await useCase.execute({
      headers: {},
      payload: JSON.stringify({}),
      provider: 'psp-sim'
    });

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(fixture.payments.payments.get(paymentId)?.status).toBe('chargeback_pending');
  });

  it('accepts orphaned or ignored webhook deliveries without failing', async () => {
    const fixture = createUnitTestContext();
    const useCase = new HandleWebhookUseCase(fixture.context);

    fixture.simulatorProvider.webhookEvent = {
      amountMinor: null,
      chargebackOutcome: null,
      deliveryId: 'delivery-ignored',
      eventType: 'ignored',
      payload: {},
      providerPaymentId: null,
      totalRefundedMinor: null
    };

    expect(
      await useCase.execute({
        headers: {},
        payload: JSON.stringify({}),
        provider: 'psp-sim'
      })
    ).toMatchObject({
      accepted: true,
      duplicate: false,
      paymentId: null
    });
  });

  it('updates payments for refund and closed chargeback webhook events', async () => {
    const { fixture, paymentId } = await createCapturedPayment();
    const useCase = new HandleWebhookUseCase(fixture.context);
    const payment = fixture.payments.payments.get(paymentId)!;

    fixture.simulatorProvider.webhookEvent = {
      amountMinor: 1_000,
      chargebackOutcome: null,
      deliveryId: 'delivery-refund',
      eventType: 'payment.refunded',
      payload: { providerPaymentId: payment.providerPaymentId },
      providerPaymentId: payment.providerPaymentId,
      totalRefundedMinor: 1_000
    };

    await useCase.execute({
      headers: {},
      payload: JSON.stringify({}),
      provider: 'psp-sim'
    });

    expect(fixture.payments.payments.get(paymentId)?.status).toBe('partially_refunded');

    fixture.simulatorProvider.webhookEvent = {
      amountMinor: 0,
      chargebackOutcome: 'won',
      deliveryId: 'delivery-chargeback-closed',
      eventType: 'chargeback.closed',
      payload: { providerPaymentId: payment.providerPaymentId },
      providerPaymentId: payment.providerPaymentId,
      totalRefundedMinor: null
    };

    await useCase.execute({
      headers: {},
      payload: JSON.stringify({}),
      provider: 'psp-sim'
    });

    expect(fixture.payments.payments.get(paymentId)?.status).toBe('chargeback_won');
  });

  it('updates voided payments and leaves unknown webhook events unchanged', async () => {
    const { fixture, paymentId } = await createCapturedPayment();
    const useCase = new HandleWebhookUseCase(fixture.context);
    const payment = fixture.payments.payments.get(paymentId)!;

    fixture.simulatorProvider.webhookEvent = {
      amountMinor: 0,
      chargebackOutcome: null,
      deliveryId: 'delivery-voided',
      eventType: 'payment.voided',
      payload: { providerPaymentId: payment.providerPaymentId },
      providerPaymentId: payment.providerPaymentId,
      totalRefundedMinor: null
    };

    await useCase.execute({
      headers: {},
      payload: JSON.stringify({}),
      provider: 'psp-sim'
    });

    expect(fixture.payments.payments.get(paymentId)?.status).toBe('voided');

    fixture.simulatorProvider.webhookEvent = {
      amountMinor: null,
      chargebackOutcome: null,
      deliveryId: 'delivery-custom',
      eventType: 'custom.event' as never,
      payload: { providerPaymentId: payment.providerPaymentId },
      providerPaymentId: payment.providerPaymentId,
      totalRefundedMinor: null
    };

    await useCase.execute({
      headers: {},
      payload: JSON.stringify({}),
      provider: 'psp-sim'
    });

    expect(fixture.payments.payments.get(paymentId)?.status).toBe('voided');
  });
});
