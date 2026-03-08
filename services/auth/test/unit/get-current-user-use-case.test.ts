import { describe, expect, it } from 'vitest';

import { GetCurrentUserUseCase } from '../../src/application/get-current-user-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

describe('GetCurrentUserUseCase', () => {
  it('returns the user profile for a user token', async () => {
    const { context, passwordService, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    users.tenantMetadata.set(tenant.id, { name: tenant.name, slug: tenant.slug });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });
    await users.assignRoles(user.id, tenant.id, ['cashier']);

    const useCase = new GetCurrentUserUseCase(context);
    const profile = await useCase.execute({
      roles: ['cashier'],
      scopes: ['openid'],
      sub: user.id,
      tenantId: tenant.id,
      tokenType: 'user'
    });

    expect(profile.email).toBe('cashier@example.com');
    expect(profile.roles).toEqual(['cashier']);
  });

  it('rejects service principals', async () => {
    const { context } = createUnitTestContext();
    const useCase = new GetCurrentUserUseCase(context);

    await expect(
      useCase.execute({
        clientId: 'edge-connector',
        roles: ['service'],
        scopes: ['device:control'],
        sub: 'client:edge-connector',
        tenantId: 'tenant-1',
        tokenType: 'service'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects user principals when the profile no longer exists', async () => {
    const { context } = createUnitTestContext();
    const useCase = new GetCurrentUserUseCase(context);

    await expect(
      useCase.execute({
        roles: ['cashier'],
        scopes: ['openid'],
        sub: 'missing-user',
        tenantId: 'tenant-1',
        tokenType: 'user'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
