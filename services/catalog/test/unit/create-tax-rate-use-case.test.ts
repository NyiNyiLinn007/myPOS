import { describe, expect, it } from 'vitest';

import { CreateTaxRateUseCase } from '../../src/application/create-tax-rate-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['catalog:write'],
  sub: 'admin-1',
  tenantId: 'tenant-1',
  tokenType: 'user' as const
};

describe('CreateTaxRateUseCase', () => {
  it('creates a tax rate', async () => {
    const { context } = createUnitTestContext();
    const useCase = new CreateTaxRateUseCase(context);

    const result = await useCase.execute({
      code: 'vat7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      principal,
      rateBps: 700
    });

    expect(result.code).toBe('VAT7');
    expect(result.rateBps).toBe(700);
  });

  it('rejects duplicate tax codes', async () => {
    const { context } = createUnitTestContext();
    const useCase = new CreateTaxRateUseCase(context);

    await useCase.execute({
      code: 'vat7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      principal,
      rateBps: 700
    });

    await expect(
      useCase.execute({
        code: 'vat7',
        inclusive: false,
        jurisdiction: 'MM',
        name: 'VAT 7%',
        principal,
        rateBps: 700
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
