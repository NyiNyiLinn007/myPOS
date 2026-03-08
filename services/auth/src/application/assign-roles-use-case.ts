import { badRequest, forbidden, notFound } from '../domain/errors';
import { normalizeRoleNames, type AuthPrincipal } from '../domain/models';

import type { ApplicationContext, RequestMetadata } from './context';

export interface AssignRolesInput extends RequestMetadata {
  actor: AuthPrincipal;
  userId: string;
  roles: string[];
}

export class AssignRolesUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: AssignRolesInput) {
    if (!input.actor.roles.includes('tenant_admin')) {
      throw forbidden('Only tenant administrators can assign roles.');
    }

    const normalizedRoles = normalizeRoleNames(input.roles);

    if (normalizedRoles.length === 0) {
      throw badRequest('At least one supported role is required.', 'invalid_roles');
    }

    return this.context.database.withTransaction(async (client) => {
      const targetUser = await this.context.repositories.users.findById(input.userId, client);

      if (!targetUser || targetUser.tenantId !== input.actor.tenantId) {
        throw notFound('Target user was not found in the caller tenant.');
      }

      await this.context.repositories.users.assignRoles(
        input.userId,
        input.actor.tenantId,
        normalizedRoles,
        input.actor.sub,
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'user.roles_assigned',
          actorId: input.actor.sub,
          actorType: input.actor.tokenType === 'service' ? 'service' : 'user',
          aggregateId: input.userId,
          aggregateType: 'user',
          ipAddress: input.ipAddress,
          payload: {
            assignedRoles: normalizedRoles
          },
          tenantId: input.actor.tenantId,
          userAgent: input.userAgent
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: input.userId,
          payload: {
            roles: normalizedRoles,
            tenantId: input.actor.tenantId,
            userId: input.userId
          },
          topic: 'auth.user.roles_assigned'
        },
        client
      );

      const profile = await this.context.repositories.users.getProfile(input.userId, client);

      if (!profile) {
        throw notFound('Updated user profile could not be loaded.');
      }

      return profile;
    });
  }
}
