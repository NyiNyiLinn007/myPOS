import { describe, expect, it } from 'vitest';

import { RegisterPaymentTokenUseCase } from '../../src/application/register-payment-token-use-case';

import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['service'],
  scopes: ['payments:write', 'payments:read'],
  sub: 'payments-service',
  tenantId: 'tenant-1',
  tokenType: 'service' as const
};

describe('RegisterPaymentTokenUseCase', () => {
  it('registers a provider token and emits audit plus outbox records', async () => {
    const fixture = createUnitTestContext();
    const useCase = new RegisterPaymentTokenUseCase(fixture.context);

    const result = await useCase.execute({
      cardBrand: 'Visa',
      cardLast4: '4242',
      metadata: { lane: '1' },
      principal,
      provider: 'psp-sim',
      providerToken: 'sim_tok_123'
    });

    expect(result.providerToken).toBe('sim_tok_123');
    expect(fixture.auditLogs.items).toHaveLength(1);
    expect(fixture.outbox.items[0]?.topic).toBe('payments.token.registered');
  });

  it('routes token registration to the selected provider', async () => {
    const fixture = createUnitTestContext();
    const useCase = new RegisterPaymentTokenUseCase(fixture.context);

    await useCase.execute({
      principal,
      provider: 'stripe',
      providerToken: 'pm_test_123'
    });

    expect(fixture.stripeProvider.registerTokenCalls).toHaveLength(1);
    expect(fixture.simulatorProvider.registerTokenCalls).toHaveLength(0);
  });
});
