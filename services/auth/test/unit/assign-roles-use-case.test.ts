import { describe, expect, it } from 'vitest';

import { AssignRolesUseCase } from '../../src/application/assign-roles-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

describe('AssignRolesUseCase', () => {
  it('assigns roles for a tenant user and publishes an outbox event', async () => {
    const { context, outbox, passwordService, tenants, users } = createUnitTestContext();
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

    const useCase = new AssignRolesUseCase(context);
    const profile = await useCase.execute({
      actor: {
        roles: ['tenant_admin'],
        scopes: ['openid'],
        sub: 'admin-1',
        tenantId: tenant.id,
        tokenType: 'user'
      },
      ipAddress: null,
      roles: ['cashier', 'auditor'],
      userAgent: null,
      userId: user.id
    });

    expect(profile.roles).toEqual(['cashier', 'auditor']);
    expect(outbox.items.at(-1)?.topic).toBe('auth.user.roles_assigned');
  });

  it('rejects cross-tenant assignments', async () => {
    const { context, passwordService, tenants, users } = createUnitTestContext();
    const homeTenant = await tenants.create({ name: 'Home Tenant', slug: 'home' });
    const otherTenant = await tenants.create({ name: 'Other Tenant', slug: 'other' });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: otherTenant.id
    });

    const useCase = new AssignRolesUseCase(context);

    await expect(
      useCase.execute({
        actor: {
          roles: ['tenant_admin'],
          scopes: ['openid'],
          sub: 'admin-1',
          tenantId: homeTenant.id,
          tokenType: 'user'
        },
        ipAddress: null,
        roles: ['cashier'],
        userAgent: null,
        userId: user.id
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects callers without tenant admin privileges', async () => {
    const { context, passwordService, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });

    const useCase = new AssignRolesUseCase(context);

    await expect(
      useCase.execute({
        actor: {
          roles: ['cashier'],
          scopes: ['openid'],
          sub: 'cashier-1',
          tenantId: tenant.id,
          tokenType: 'user'
        },
        ipAddress: null,
        roles: ['auditor'],
        userAgent: null,
        userId: user.id
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects unsupported role names', async () => {
    const { context, passwordService, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });

    const useCase = new AssignRolesUseCase(context);

    await expect(
      useCase.execute({
        actor: {
          roles: ['tenant_admin'],
          scopes: ['openid'],
          sub: 'admin-1',
          tenantId: tenant.id,
          tokenType: 'user'
        },
        ipAddress: null,
        roles: ['unsupported-role'],
        userAgent: null,
        userId: user.id
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
