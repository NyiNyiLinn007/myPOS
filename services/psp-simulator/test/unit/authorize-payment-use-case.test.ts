import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';

import { createUnitTestContext } from '../helpers/fakes';

describe('AuthorizePaymentUseCase', () => {
  it('authorizes manual payments and is idempotent', async () => {
    const fixture = createUnitTestContext();
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    const first = await useCase.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-1',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: 'sim_tok_123'
    });

    const second = await useCase.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-1',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: 'sim_tok_123'
    });

    expect(first.status).toBe('authorized');
    expect(second.providerPaymentId).toBe(first.providerPaymentId);
  });

  it('supports automatic capture and scenario-based authorization failures', async () => {
    const fixture = createUnitTestContext();
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    const captured = await useCase.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      captureMode: 'automatic',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-auto',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: 'sim_tok_123'
    });

    const failed = await useCase.execute({
      actorId: 'payments-service',
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-failed',
      metadata: {
        simulationScenario: 'authorize_fail'
      },
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentToken: 'sim_tok_decline'
    });

    expect(captured.status).toBe('captured');
    expect(failed.status).toBe('failed');
  });
});
