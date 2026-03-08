import { describe, expect, it } from 'vitest';

import { RegisterUserUseCase } from '../../src/application/register-user-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

describe('RegisterUserUseCase', () => {
  it('allows a tenant admin to create a user with requested roles', async () => {
    const { context, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    users.tenantMetadata.set(tenant.id, { name: tenant.name, slug: tenant.slug });
    const useCase = new RegisterUserUseCase(context);

    const result = await useCase.execute({
      actor: {
        roles: ['tenant_admin'],
        scopes: ['openid'],
        sub: 'admin-1',
        tenantId: tenant.id,
        tokenType: 'user'
      },
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      ipAddress: null,
      password: 'correct horse battery staple',
      roles: ['cashier', 'auditor']
      ,
      userAgent: null
    });

    expect(result.roles).toEqual(['cashier', 'auditor']);
    expect(await users.findByEmail(tenant.id, 'cashier@example.com')).not.toBeNull();
  });

  it('forces cashier role during self registration', async () => {
    const { context, tenants } = createUnitTestContext();
    context.config.allowSelfRegistration = true;
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const useCase = new RegisterUserUseCase(context);

    const result = await useCase.execute({
      email: 'self@example.com',
      familyName: 'Register',
      givenName: 'Self',
      ipAddress: null,
      password: 'correct horse battery staple',
      roles: ['tenant_admin'],
      tenantSlug: tenant.slug,
      userAgent: null
    });

    expect(result.roles).toEqual(['cashier']);
  });

  it('rejects duplicate emails within the same tenant', async () => {
    const { context, tenants, users, passwordService } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const passwordHash = await passwordService.hash('correct horse battery staple');

    await users.create({
      email: 'cashier@example.com',
      familyName: 'Existing',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });

    const useCase = new RegisterUserUseCase(context);

    await expect(
      useCase.execute({
        actor: {
          roles: ['tenant_admin'],
          scopes: ['openid'],
          sub: 'admin-1',
          tenantId: tenant.id,
          tokenType: 'user'
        },
        email: 'cashier@example.com',
        familyName: 'User',
        givenName: 'Cashier',
        ipAddress: null,
        password: 'correct horse battery staple'
        ,
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects self registration when disabled', async () => {
    const { context, tenants } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const useCase = new RegisterUserUseCase(context);

    await expect(
      useCase.execute({
        email: 'self@example.com',
        familyName: 'Register',
        givenName: 'Self',
        ipAddress: null,
        password: 'correct horse battery staple',
        tenantSlug: tenant.slug,
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects non-admin actors', async () => {
    const { context, tenants } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const useCase = new RegisterUserUseCase(context);

    await expect(
      useCase.execute({
        actor: {
          roles: ['cashier'],
          scopes: ['openid'],
          sub: 'cashier-1',
          tenantId: tenant.id,
          tokenType: 'user'
        },
        email: 'cashier2@example.com',
        familyName: 'User',
        givenName: 'Cashier',
        ipAddress: null,
        password: 'correct horse battery staple',
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
