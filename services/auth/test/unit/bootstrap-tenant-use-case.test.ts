import { describe, expect, it } from 'vitest';

import { BootstrapTenantUseCase } from '../../src/application/bootstrap-tenant-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

describe('BootstrapTenantUseCase', () => {
  it('creates a tenant, admin user, audit entry, and outbox events', async () => {
    const { auditLogs, context, outbox, tenants, users } = createUnitTestContext();
    const useCase = new BootstrapTenantUseCase(context);

    const result = await useCase.execute({
      adminEmail: 'admin@example.com',
      adminPassword: 'correct horse battery staple',
      familyName: 'Admin',
      givenName: 'Store',
      ipAddress: null,
      tenantName: 'Demo Store',
      tenantSlug: 'demo-store',
      userAgent: null
    });

    expect(result.tenant.slug).toBe('demo-store');
    expect(result.adminUser.roles).toEqual(['tenant_admin']);
    expect(await tenants.findBySlug('demo-store')).not.toBeNull();
    expect(await users.findByEmail(result.tenant.id, 'admin@example.com')).not.toBeNull();
    expect(auditLogs.items).toHaveLength(1);
    expect(outbox.items).toHaveLength(2);
  });

  it('rejects bootstrap when disabled', async () => {
    const { context } = createUnitTestContext();
    context.config.allowBootstrapTenant = false;
    const useCase = new BootstrapTenantUseCase(context);

    await expect(
      useCase.execute({
        adminEmail: 'admin@example.com',
        adminPassword: 'correct horse battery staple',
        familyName: 'Admin',
        givenName: 'Store',
        ipAddress: null,
        tenantName: 'Demo Store',
        tenantSlug: 'demo-store',
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects duplicate tenant slugs', async () => {
    const { context } = createUnitTestContext();
    const useCase = new BootstrapTenantUseCase(context);

    await useCase.execute({
      adminEmail: 'first@example.com',
      adminPassword: 'correct horse battery staple',
      familyName: 'Admin',
      givenName: 'First',
      ipAddress: null,
      tenantName: 'First Store',
      tenantSlug: 'demo-store',
      userAgent: null
    });

    await expect(
      useCase.execute({
        adminEmail: 'second@example.com',
        adminPassword: 'correct horse battery staple',
        familyName: 'Admin',
        givenName: 'Second',
        ipAddress: null,
        tenantName: 'Second Store',
        tenantSlug: 'demo-store',
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
