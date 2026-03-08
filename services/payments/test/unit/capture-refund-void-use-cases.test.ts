import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
import { CapturePaymentUseCase } from '../../src/application/capture-payment-use-case';
import { RefundPaymentUseCase } from '../../src/application/refund-payment-use-case';
import { RegisterPaymentTokenUseCase } from '../../src/application/register-payment-token-use-case';
import { VoidPaymentUseCase } from '../../src/application/void-payment-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['service'],
  scopes: ['payments:write', 'payments:read'],
  sub: 'payments-service',
  tenantId: 'tenant-1',
  tokenType: 'service' as const
};

const createAuthorizedPayment = async () => {
  const fixture = createUnitTestContext();
  const registerToken = new RegisterPaymentTokenUseCase(fixture.context);
  const authorizePayment = new AuthorizePaymentUseCase(fixture.context);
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

  return { fixture, payment };
};

describe('Capture, refund, and void payment use cases', () => {
  it('captures payments, supports idempotency, and rejects over-capture', async () => {
    const { fixture, payment } = await createAuthorizedPayment();
    const useCase = new CapturePaymentUseCase(fixture.context);

    const captured = await useCase.execute({
      amountMinor: 1_000,
      idempotencyKey: 'cap-1',
      paymentId: payment.id,
      principal
    });

    const repeated = await useCase.execute({
      amountMinor: 1_000,
      idempotencyKey: 'cap-1',
      paymentId: payment.id,
      principal
    });

    expect(captured.capturedMinor).toBe(1_000);
    expect(repeated.operations.filter((operation) => operation.operationType === 'capture')).toHaveLength(1);

    await expect(
      useCase.execute({
        amountMinor: 6_000,
        idempotencyKey: 'cap-too-much',
        paymentId: payment.id,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('keeps the authorization state when capture fails', async () => {
    const { fixture, payment } = await createAuthorizedPayment();
    fixture.simulatorProvider.captureResult = {
      ...fixture.simulatorProvider.captureResult,
      failureCode: 'temporary_failure',
      failureMessage: 'Try again later',
      status: 'failed'
    };
    const useCase = new CapturePaymentUseCase(fixture.context);

    const result = await useCase.execute({
      amountMinor: 1_000,
      idempotencyKey: 'cap-failed',
      paymentId: payment.id,
      principal
    });

    expect(result.status).toBe('authorized');
    expect(result.lastFailureCode).toBe('temporary_failure');
  });

  it('rejects missing and non-capturable payments and surfaces reload failures', async () => {
    const { fixture, payment } = await createAuthorizedPayment();
    const useCase = new CapturePaymentUseCase(fixture.context);

    await expect(
      useCase.execute({
        amountMinor: 1_000,
        idempotencyKey: 'cap-missing',
        paymentId: 'missing-payment',
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);

    fixture.payments.payments.get(payment.id)!.status = 'failed';

    await expect(
      useCase.execute({
        amountMinor: 1_000,
        idempotencyKey: 'cap-invalid-status',
        paymentId: payment.id,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);

    fixture.payments.payments.get(payment.id)!.status = 'authorized';
    fixture.payments.getPaymentDetail = async () => null;

    await expect(
      useCase.execute({
        amountMinor: 1_000,
        idempotencyKey: 'cap-reload-failure',
        paymentId: payment.id,
        principal
      })
    ).rejects.toThrow('Captured payment could not be loaded.');
  });

  it('refunds partially and fully, including idempotency', async () => {
    const { fixture, payment } = await createAuthorizedPayment();
    const capture = new CapturePaymentUseCase(fixture.context);
    const refund = new RefundPaymentUseCase(fixture.context);

    await capture.execute({
      amountMinor: 5_350,
      idempotencyKey: 'cap-1',
      paymentId: payment.id,
      principal
    });

    const partial = await refund.execute({
      amountMinor: 1_000,
      idempotencyKey: 'ref-1',
      paymentId: payment.id,
      principal
    });

    const repeated = await refund.execute({
      amountMinor: 1_000,
      idempotencyKey: 'ref-1',
      paymentId: payment.id,
      principal
    });

    const full = await refund.execute({
      amountMinor: 4_350,
      idempotencyKey: 'ref-2',
      paymentId: payment.id,
      principal
    });

    expect(partial.status).toBe('partially_refunded');
    expect(repeated.refundedMinor).toBe(1_000);
    expect(full.status).toBe('refunded');
  });

  it('rejects invalid refund and void requests', async () => {
    const { fixture, payment } = await createAuthorizedPayment();
    const refund = new RefundPaymentUseCase(fixture.context);
    const voidPayment = new VoidPaymentUseCase(fixture.context);

    await expect(
      refund.execute({
        amountMinor: 1_000,
        idempotencyKey: 'ref-before-capture',
        paymentId: payment.id,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);

    fixture.payments.payments.get(payment.id)!.capturedMinor = 100;

    await expect(
      voidPayment.execute({
        idempotencyKey: 'void-captured',
        paymentId: payment.id,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('voids authorized payments and treats repeat voids idempotently', async () => {
    const { fixture, payment } = await createAuthorizedPayment();
    const voidPayment = new VoidPaymentUseCase(fixture.context);

    const first = await voidPayment.execute({
      idempotencyKey: 'void-1',
      paymentId: payment.id,
      principal,
      reason: 'cashier_cancelled'
    });

    const second = await voidPayment.execute({
      idempotencyKey: 'void-2',
      paymentId: payment.id,
      principal
    });

    expect(first.status).toBe('voided');
    expect(second.status).toBe('voided');
  });

  it('records failed refunds and failed voids without changing the aggregate status', async () => {
    const { fixture, payment } = await createAuthorizedPayment();
    const capture = new CapturePaymentUseCase(fixture.context);
    const refund = new RefundPaymentUseCase(fixture.context);
    const voidPayment = new VoidPaymentUseCase(fixture.context);

    await capture.execute({
      amountMinor: 5_350,
      idempotencyKey: 'cap-1',
      paymentId: payment.id,
      principal
    });

    fixture.simulatorProvider.refundResult = {
      ...fixture.simulatorProvider.refundResult,
      failureCode: 'processor_error',
      failureMessage: 'Processor unavailable',
      status: 'failed'
    };

    const failedRefund = await refund.execute({
      amountMinor: 1_000,
      idempotencyKey: 'ref-failed',
      paymentId: payment.id,
      principal
    });

    expect(failedRefund.status).toBe('captured');
    expect(failedRefund.lastFailureCode).toBe('processor_error');

    const { fixture: voidFixture, payment: voidablePayment } = await createAuthorizedPayment();
    voidFixture.simulatorProvider.voidResult = {
      ...voidFixture.simulatorProvider.voidResult,
      failureCode: 'gateway_timeout',
      failureMessage: 'Gateway timed out',
      status: 'failed'
    };
    const failingVoid = new VoidPaymentUseCase(voidFixture.context);

    const failedVoid = await failingVoid.execute({
      idempotencyKey: 'void-failed',
      paymentId: voidablePayment.id,
      principal
    });

    expect(failedVoid.status).toBe('authorized');
    expect(failedVoid.lastFailureCode).toBe('gateway_timeout');
  });
});
