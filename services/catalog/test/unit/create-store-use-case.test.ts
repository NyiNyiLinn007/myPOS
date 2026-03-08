import { describe, expect, it } from 'vitest';

import { CreateStoreUseCase } from '../../src/application/create-store-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['catalog:write'],
  sub: 'admin-1',
  tenantId: 'tenant-1',
  tokenType: 'user' as const
};

describe('CreateStoreUseCase', () => {
  it('creates a store and outbox event', async () => {
    const { context, outbox } = createUnitTestContext();
    const useCase = new CreateStoreUseCase(context);

    const result = await useCase.execute({
      code: 'front',
      name: 'Front Register',
      principal
    });

    expect(result.code).toBe('FRONT');
    expect(outbox.items.at(-1)?.topic).toBe('catalog.store.created');
  });

  it('rejects duplicate store codes', async () => {
    const { context } = createUnitTestContext();
    const useCase = new CreateStoreUseCase(context);

    await useCase.execute({
      code: 'front',
      name: 'Front Register',
      principal
    });

    await expect(
      useCase.execute({
        code: 'front',
        name: 'Another Front Register',
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
