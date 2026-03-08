import { conflict, forbidden } from '../domain/errors';
import { normalizeEmail, type RoleName } from '../domain/models';
import { isUniqueViolation } from '../infra/postgres-errors';

import type { ApplicationContext, RequestMetadata } from './context';

export interface BootstrapTenantInput extends RequestMetadata {
  tenantName: string;
  tenantSlug: string;
  adminEmail: string;
  adminPassword: string;
  givenName: string;
  familyName: string;
}

export class BootstrapTenantUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: BootstrapTenantInput): Promise<{
    tenant: {
      id: string;
      slug: string;
      name: string;
      status: 'active' | 'suspended';
    };
    adminUser: {
      id: string;
      tenantId: string;
      email: string;
      givenName: string;
      familyName: string;
      status: 'active' | 'disabled';
      roles: RoleName[];
    };
  }> {
    if (!this.context.config.allowBootstrapTenant) {
      throw forbidden('Tenant bootstrap is disabled for this environment.');
    }

    try {
      return await this.context.database.withTransaction(async (client) => {
        const tenant = await this.context.repositories.tenants.create(
          {
            name: input.tenantName.trim(),
            slug: input.tenantSlug.trim().toLowerCase()
          },
          client
        );

        const passwordHash = await this.context.passwordService.hash(input.adminPassword);
        const user = await this.context.repositories.users.create(
          {
            email: normalizeEmail(input.adminEmail),
            familyName: input.familyName.trim(),
            givenName: input.givenName.trim(),
            passwordHash,
            tenantId: tenant.id
          },
          client
        );

        const roles = await this.context.repositories.users.assignRoles(
          user.id,
          tenant.id,
          ['tenant_admin'],
          user.id,
          client
        );

        await this.context.repositories.auditLogs.append(
          {
            action: 'tenant.bootstrapped',
            actorId: user.id,
            actorType: 'user',
            aggregateId: tenant.id,
            aggregateType: 'tenant',
            ipAddress: input.ipAddress,
            payload: {
              adminEmail: user.email,
              roles
            },
            tenantId: tenant.id,
            userAgent: input.userAgent
          },
          client
        );

        await this.context.repositories.outbox.enqueue(
          {
            eventKey: tenant.id,
            payload: {
              adminUserId: user.id,
              tenantId: tenant.id,
              tenantSlug: tenant.slug
            },
            topic: 'auth.tenant.bootstrapped'
          },
          client
        );

        await this.context.repositories.outbox.enqueue(
          {
            eventKey: user.id,
            payload: {
              email: user.email,
              roles,
              tenantId: tenant.id,
              userId: user.id
            },
            topic: 'auth.user.created'
          },
          client
        );

        return {
          adminUser: {
            email: user.email,
            familyName: user.familyName,
            givenName: user.givenName,
            id: user.id,
            roles,
            status: user.status,
            tenantId: user.tenantId
          },
          tenant: {
            id: tenant.id,
            name: tenant.name,
            slug: tenant.slug,
            status: tenant.status
          }
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('The tenant slug or admin email already exists.');
      }

      throw error;
    }
  }
}
