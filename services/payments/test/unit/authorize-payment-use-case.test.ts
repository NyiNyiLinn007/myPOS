import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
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

const registerToken = async () => {
  const fixture = createUnitTestContext();
  const register = new RegisterPaymentTokenUseCase(fixture.context);
  const token = await register.execute({
    principal,
    provider: 'psp-sim',
    providerToken: 'sim_tok_123'
  });

  return { fixture, token };
};

describe('AuthorizePaymentUseCase', () => {
  it('authorizes a payment against a registered token', async () => {
    const { fixture, token } = await registerToken();
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    const payment = await useCase.execute({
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

    expect(payment.status).toBe('authorized');
    expect(payment.operations).toHaveLength(1);
  });

  it('is idempotent for repeated authorization keys', async () => {
    const { fixture, token } = await registerToken();
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    await useCase.execute({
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

    const second = await useCase.execute({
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

    expect(second.operations).toHaveLength(1);
  });

  it('rejects missing, revoked, or mismatched payment tokens', async () => {
    const { fixture, token } = await registerToken();
    fixture.payments.tokens.get(token.id)!.revokedAt = new Date();
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    await expect(
      useCase.execute({
        amountMinor: 5_350,
        captureMode: 'manual',
        currencyCode: 'MMK',
        idempotencyKey: 'auth-revoked',
        orderId: '11111111-1111-1111-1111-111111111111',
        paymentTokenId: token.id,
        principal,
        provider: 'psp-sim',
        storeId: '22222222-2222-2222-2222-222222222222'
      })
    ).rejects.toBeInstanceOf(DomainError);

    const activeToken = await new RegisterPaymentTokenUseCase(fixture.context).execute({
      principal,
      provider: 'stripe',
      providerToken: 'pm_test_123'
    });

    await expect(
      useCase.execute({
        amountMinor: 5_350,
        captureMode: 'manual',
        currencyCode: 'MMK',
        idempotencyKey: 'auth-mismatch',
        orderId: '11111111-1111-1111-1111-111111111111',
        paymentTokenId: activeToken.id,
        principal,
        provider: 'psp-sim',
        storeId: '22222222-2222-2222-2222-222222222222'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('persists failed authorizations returned by the provider', async () => {
    const { fixture, token } = await registerToken();
    fixture.simulatorProvider.authorizeResult = {
      ...fixture.simulatorProvider.authorizeResult,
      failureCode: 'card_declined',
      failureMessage: 'Declined',
      status: 'failed'
    };
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    const payment = await useCase.execute({
      amountMinor: 5_350,
      captureMode: 'manual',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-failed',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentTokenId: token.id,
      principal,
      provider: 'psp-sim',
      storeId: '22222222-2222-2222-2222-222222222222'
    });

    expect(payment.status).toBe('failed');
    expect(fixture.outbox.items.at(-1)?.topic).toBe('payments.payment.failed');
  });

  it('supports providers that capture during authorization', async () => {
    const { fixture, token } = await registerToken();
    fixture.simulatorProvider.authorizeResult = {
      ...fixture.simulatorProvider.authorizeResult,
      capturedMinor: 5_350,
      status: 'captured'
    };
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    const payment = await useCase.execute({
      amountMinor: 5_350,
      captureMode: 'automatic',
      currencyCode: 'MMK',
      idempotencyKey: 'auth-auto-capture',
      orderId: '11111111-1111-1111-1111-111111111111',
      paymentTokenId: token.id,
      principal,
      provider: 'psp-sim',
      storeId: '22222222-2222-2222-2222-222222222222'
    });

    expect(payment.status).toBe('captured');
    expect(fixture.outbox.items.at(-1)?.topic).toBe('payments.payment.captured');
  });

  it('rejects missing payment tokens and surfaces reload errors', async () => {
    const { fixture, token } = await registerToken();
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    await expect(
      useCase.execute({
        amountMinor: 5_350,
        captureMode: 'manual',
        currencyCode: 'MMK',
        idempotencyKey: 'auth-missing-token',
        orderId: '11111111-1111-1111-1111-111111111111',
        paymentTokenId: 'missing-token',
        principal,
        provider: 'psp-sim',
        storeId: '22222222-2222-2222-2222-222222222222'
      })
    ).rejects.toBeInstanceOf(DomainError);

    fixture.payments.getPaymentDetail = async () => null;

    await expect(
      useCase.execute({
        amountMinor: 5_350,
        captureMode: 'manual',
        currencyCode: 'MMK',
        idempotencyKey: 'auth-reload-failure',
        orderId: '11111111-1111-1111-1111-111111111111',
        paymentTokenId: token.id,
        principal,
        provider: 'psp-sim',
        storeId: '22222222-2222-2222-2222-222222222222'
      })
    ).rejects.toThrow('Authorized payment could not be loaded.');
  });
});
