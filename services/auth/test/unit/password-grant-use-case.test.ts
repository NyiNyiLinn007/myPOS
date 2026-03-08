import { describe, expect, it } from 'vitest';

import { PasswordGrantUseCase } from '../../src/application/password-grant-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

describe('PasswordGrantUseCase', () => {
  it('issues access and refresh tokens for a valid user', async () => {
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
    await users.assignRoles(user.id, tenant.id, ['cashier']);

    const useCase = new PasswordGrantUseCase(context);
    const result = await useCase.execute({
      ipAddress: null,
      password: 'correct horse battery staple',
      tenantSlug: tenant.slug,
      userAgent: null,
      username: user.email
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.refreshToken).toBeTruthy();
    expect(context.accessTokenService.verify(result.accessToken).sub).toBe(user.id);
  });

  it('audits and rejects an invalid password', async () => {
    const { auditLogs, context, passwordService, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });
    await users.assignRoles(user.id, tenant.id, ['cashier']);

    const useCase = new PasswordGrantUseCase(context);

    await expect(
      useCase.execute({
        ipAddress: null,
        password: 'wrong password value',
        tenantSlug: tenant.slug,
        userAgent: null,
        username: user.email
      })
    ).rejects.toBeInstanceOf(DomainError);

    expect(auditLogs.items.at(-1)?.action).toBe('auth.password_grant_failed');
  });

  it('rejects users in inactive tenants', async () => {
    const { context, passwordService, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    tenant.status = 'suspended';
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });
    await users.assignRoles(user.id, tenant.id, ['cashier']);

    const useCase = new PasswordGrantUseCase(context);

    await expect(
      useCase.execute({
        ipAddress: null,
        password: 'correct horse battery staple',
        tenantSlug: tenant.slug,
        userAgent: null,
        username: user.email
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects unknown tenant slugs', async () => {
    const { context } = createUnitTestContext();
    const useCase = new PasswordGrantUseCase(context);

    await expect(
      useCase.execute({
        ipAddress: null,
        password: 'correct horse battery staple',
        tenantSlug: 'missing',
        userAgent: null,
        username: 'cashier@example.com'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects missing users', async () => {
    const { context, tenants } = createUnitTestContext();
    await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const useCase = new PasswordGrantUseCase(context);

    await expect(
      useCase.execute({
        ipAddress: null,
        password: 'correct horse battery staple',
        tenantSlug: 'demo',
        userAgent: null,
        username: 'missing@example.com'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
