import { badRequest, conflict, forbidden, notFound } from '../domain/errors';
import { normalizeEmail, normalizeRoleNames, type AuthPrincipal, type RoleName } from '../domain/models';
import { isUniqueViolation } from '../infra/postgres-errors';

import type { ApplicationContext, RequestMetadata } from './context';

export interface RegisterUserInput extends RequestMetadata {
  actor?: AuthPrincipal | undefined;
  tenantId?: string | undefined;
  tenantSlug?: string | undefined;
  email: string;
  password: string;
  givenName: string;
  familyName: string;
  roles?: string[] | undefined;
}

export class RegisterUserUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RegisterUserInput): Promise<{
    id: string;
    tenantId: string;
    email: string;
    givenName: string;
    familyName: string;
    status: 'active' | 'disabled';
    roles: RoleName[];
  }> {
    const actor = input.actor;
    const requestedRoles = normalizeRoleNames(input.roles ?? ['cashier']);

    if (!actor && !this.context.config.allowSelfRegistration) {
      throw forbidden('Self-registration is disabled.');
    }

    if (actor && !actor.roles.includes('tenant_admin')) {
      throw forbidden('Only tenant administrators can create users.');
    }

    const tenantId = await this.resolveTenantId(actor, input.tenantId, input.tenantSlug);
    const effectiveRoles: RoleName[] = actor ? requestedRoles : ['cashier'];

    if (actor && effectiveRoles.length === 0) {
      throw badRequest('At least one supported role is required.', 'invalid_roles');
    }

    try {
      return await this.context.database.withTransaction(async (client) => {
        const passwordHash = await this.context.passwordService.hash(input.password);
        const user = await this.context.repositories.users.create(
          {
            email: normalizeEmail(input.email),
            familyName: input.familyName.trim(),
            givenName: input.givenName.trim(),
            passwordHash,
            tenantId
          },
          client
        );

        const roles = await this.context.repositories.users.assignRoles(
          user.id,
          tenantId,
          effectiveRoles,
          actor?.sub ?? user.id,
          client
        );

        await this.context.repositories.auditLogs.append(
          {
            action: 'user.registered',
            actorId: actor?.sub ?? user.id,
            actorType: actor?.tokenType === 'service' ? 'service' : actor ? 'user' : 'anonymous',
            aggregateId: user.id,
            aggregateType: 'user',
            ipAddress: input.ipAddress,
            payload: {
              createdUserEmail: user.email,
              roles
            },
            tenantId,
            userAgent: input.userAgent
          },
          client
        );

        await this.context.repositories.outbox.enqueue(
          {
            eventKey: user.id,
            payload: {
              email: user.email,
              roles,
              tenantId,
              userId: user.id
            },
            topic: 'auth.user.created'
          },
          client
        );

        this.context.metrics.registrationCounter.inc({ outcome: 'success' });

        return {
          email: user.email,
          familyName: user.familyName,
          givenName: user.givenName,
          id: user.id,
          roles,
          status: user.status,
          tenantId: user.tenantId
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        this.context.metrics.registrationCounter.inc({ outcome: 'duplicate' });
        throw conflict('A user with this email already exists for the tenant.', 'user_exists');
      }

      this.context.metrics.registrationCounter.inc({ outcome: 'error' });
      throw error;
    }
  }

  private async resolveTenantId(
    actor: AuthPrincipal | undefined,
    tenantId?: string,
    tenantSlug?: string
  ): Promise<string> {
    if (actor) {
      return actor.tenantId;
    }

    if (tenantId) {
      const tenant = await this.context.repositories.tenants.findById(tenantId);
      if (!tenant) {
        throw notFound('Tenant not found.');
      }
      return tenant.id;
    }

    if (tenantSlug) {
      const tenant = await this.context.repositories.tenants.findBySlug(tenantSlug.trim().toLowerCase());
      if (!tenant) {
        throw notFound('Tenant not found.');
      }
      return tenant.id;
    }

    throw forbidden('Tenant context is required.');
  }
}
