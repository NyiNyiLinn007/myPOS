import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
import { CapturePaymentUseCase } from '../../src/application/capture-payment-use-case';
import { RefundPaymentUseCase } from '../../src/application/refund-payment-use-case';
import { VoidPaymentUseCase } from '../../src/application/void-payment-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const authorize = async (paymentToken = 'sim_tok_123', metadata?: Record<string, unknown>) => {
  const fixture = createUnitTestContext();
  const authorizePayment = new AuthorizePaymentUseCase(fixture.context);
  const payment = await authorizePayment.execute({
    actorId: 'payments-service',
    amountMinor: 5_350,
    captureMode: 'manual',
    currencyCode: 'MMK',
    idempotencyKey: `auth-${paymentToken}`,
    metadata,
    orderId: '11111111-1111-1111-1111-111111111111',
    paymentToken
  });

  return { fixture, payment };
};

describe('CapturePaymentUseCase, RefundPaymentUseCase, and VoidPaymentUseCase', () => {
  it('captures payments and rejects over-capture', async () => {
    const { fixture, payment } = await authorize();
    const useCase = new CapturePaymentUseCase(fixture.context);

    const captured = await useCase.execute({
      actorId: 'payments-service',
      amountMinor: 1_000,
      idempotencyKey: 'cap-1',
      providerPaymentId: payment.providerPaymentId
    });

    expect(captured.status).toBe('captured');

    await expect(
      useCase.execute({
        actorId: 'payments-service',
        amountMinor: 10_000,
        idempotencyKey: 'cap-too-much',
        providerPaymentId: payment.providerPaymentId
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('returns failed capture responses for failure scenarios', async () => {
    const { fixture, payment } = await authorize('sim_tok_capturefail');
    const useCase = new CapturePaymentUseCase(fixture.context);

    const result = await useCase.execute({
      actorId: 'payments-service',
      amountMinor: 1_000,
      idempotencyKey: 'cap-failed',
      providerPaymentId: payment.providerPaymentId
    });

    expect(result.status).toBe('failed');
  });

  it('returns idempotent capture responses for repeated requests', async () => {
    const { fixture, payment } = await authorize();
    const useCase = new CapturePaymentUseCase(fixture.context);

    await useCase.execute({
      actorId: 'payments-service',
      amountMinor: 1_000,
      idempotencyKey: 'cap-idempotent',
      providerPaymentId: payment.providerPaymentId
    });

    await expect(
      useCase.execute({
        actorId: 'payments-service',
        amountMinor: 1_000,
        idempotencyKey: 'cap-idempotent',
        providerPaymentId: payment.providerPaymentId
      })
    ).resolves.toMatchObject({
      capturedMinor: 1_000,
      rawResponse: {
        idempotent: true
      },
      status: 'captured'
    });
  });

  it('rejects captures for missing or failed payments', async () => {
    const missingFixture = createUnitTestContext();
    const captureMissing = new CapturePaymentUseCase(missingFixture.context);

    await expect(
      captureMissing.execute({
        actorId: 'payments-service',
        amountMinor: 1_000,
        idempotencyKey: 'cap-missing',
        providerPaymentId: 'missing'
      })
    ).rejects.toBeInstanceOf(DomainError);

    const { fixture, payment } = await authorize('sim_tok_decline');
    const captureFailed = new CapturePaymentUseCase(fixture.context);

    await expect(
      captureFailed.execute({
        actorId: 'payments-service',
        amountMinor: 1_000,
        idempotencyKey: 'cap-invalid-status',
        providerPaymentId: payment.providerPaymentId
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('refunds captured payments and supports refund failures', async () => {
    const { fixture, payment } = await authorize();
    const capture = new CapturePaymentUseCase(fixture.context);
    const refund = new RefundPaymentUseCase(fixture.context);

    await capture.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      idempotencyKey: 'cap-1',
      providerPaymentId: payment.providerPaymentId
    });

    const refunded = await refund.execute({
      actorId: 'payments-service',
      amountMinor: 1_000,
      idempotencyKey: 'ref-1',
      providerPaymentId: payment.providerPaymentId
    });

    expect(refunded.status).toBe('refunded');

    const failedFixture = await authorize('sim_tok_refundfail');
    const failedCapture = new CapturePaymentUseCase(failedFixture.fixture.context);
    const failedRefund = new RefundPaymentUseCase(failedFixture.fixture.context);
    await failedCapture.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      idempotencyKey: 'cap-1',
      providerPaymentId: failedFixture.payment.providerPaymentId
    });

    expect(
      await failedRefund.execute({
        actorId: 'payments-service',
        amountMinor: 1_000,
        idempotencyKey: 'ref-failed',
        providerPaymentId: failedFixture.payment.providerPaymentId
      })
    ).toMatchObject({
      status: 'failed'
    });
  });

  it('returns idempotent refund responses and rejects invalid refund requests', async () => {
    const authorizedFixture = await authorize();
    const refundAuthorized = new RefundPaymentUseCase(authorizedFixture.fixture.context);

    await expect(
      refundAuthorized.execute({
        actorId: 'payments-service',
        amountMinor: 500,
        idempotencyKey: 'ref-not-captured',
        providerPaymentId: authorizedFixture.payment.providerPaymentId
      })
    ).rejects.toBeInstanceOf(DomainError);

    const { fixture, payment } = await authorize();
    const capture = new CapturePaymentUseCase(fixture.context);
    const refund = new RefundPaymentUseCase(fixture.context);

    await capture.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      idempotencyKey: 'cap-refund',
      providerPaymentId: payment.providerPaymentId
    });

    await refund.execute({
      actorId: 'payments-service',
      amountMinor: 1_000,
      idempotencyKey: 'ref-idempotent',
      providerPaymentId: payment.providerPaymentId
    });

    await expect(
      refund.execute({
        actorId: 'payments-service',
        amountMinor: 1_000,
        idempotencyKey: 'ref-idempotent',
        providerPaymentId: payment.providerPaymentId
      })
    ).resolves.toMatchObject({
      rawResponse: {
        idempotent: true
      },
      refundedMinor: 1_000,
      status: 'refunded'
    });

    await expect(
      refund.execute({
        actorId: 'payments-service',
        amountMinor: 10_000,
        idempotencyKey: 'ref-too-much',
        providerPaymentId: payment.providerPaymentId
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects refunds for unknown payments', async () => {
    const fixture = createUnitTestContext();
    const refund = new RefundPaymentUseCase(fixture.context);

    await expect(
      refund.execute({
        actorId: 'payments-service',
        amountMinor: 500,
        idempotencyKey: 'ref-missing',
        providerPaymentId: 'missing'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('voids authorized payments and rejects voiding captured ones', async () => {
    const { fixture, payment } = await authorize();
    const voidPayment = new VoidPaymentUseCase(fixture.context);

    expect(
      await voidPayment.execute({
        actorId: 'payments-service',
        idempotencyKey: 'void-1',
        providerPaymentId: payment.providerPaymentId
      })
    ).toMatchObject({
      status: 'voided'
    });

    const capturedFixture = await authorize();
    const capture = new CapturePaymentUseCase(capturedFixture.fixture.context);
    const invalidVoid = new VoidPaymentUseCase(capturedFixture.fixture.context);
    await capture.execute({
      actorId: 'payments-service',
      amountMinor: 1_000,
      idempotencyKey: 'cap-1',
      providerPaymentId: capturedFixture.payment.providerPaymentId
    });

    await expect(
      invalidVoid.execute({
        actorId: 'payments-service',
        idempotencyKey: 'void-invalid',
        providerPaymentId: capturedFixture.payment.providerPaymentId
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('returns failed or idempotent void responses based on scenario and current state', async () => {
    const failedFixture = await authorize('sim_tok_voidfail');
    const failedVoid = new VoidPaymentUseCase(failedFixture.fixture.context);

    expect(
      await failedVoid.execute({
        actorId: 'payments-service',
        idempotencyKey: 'void-failed',
        providerPaymentId: failedFixture.payment.providerPaymentId
      })
    ).toMatchObject({
      status: 'failed'
    });

    await expect(
      failedVoid.execute({
        actorId: 'payments-service',
        idempotencyKey: 'void-failed',
        providerPaymentId: failedFixture.payment.providerPaymentId
      })
    ).resolves.toMatchObject({
      rawResponse: {
        idempotent: true
      },
      status: 'failed'
    });

    const { fixture, payment } = await authorize();
    const voidPayment = new VoidPaymentUseCase(fixture.context);

    await voidPayment.execute({
      actorId: 'payments-service',
      idempotencyKey: 'void-complete',
      providerPaymentId: payment.providerPaymentId
    });

    await expect(
      voidPayment.execute({
        actorId: 'payments-service',
        idempotencyKey: 'void-after-voided',
        providerPaymentId: payment.providerPaymentId
      })
    ).resolves.toMatchObject({
      rawResponse: {
        idempotent: true
      },
      status: 'voided'
    });
  });

  it('rejects voids for unknown payments', async () => {
    const fixture = createUnitTestContext();
    const voidPayment = new VoidPaymentUseCase(fixture.context);

    await expect(
      voidPayment.execute({
        actorId: 'payments-service',
        idempotencyKey: 'void-missing',
        providerPaymentId: 'missing'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
