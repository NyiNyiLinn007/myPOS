import { randomUUID } from 'crypto';

import { unauthorized } from '../domain/errors';
import { normalizeEmail } from '../domain/models';

import type { ApplicationContext, RequestMetadata } from './context';

export interface PasswordGrantInput extends RequestMetadata {
  tenantSlug: string;
  username: string;
  password: string;
}

export interface TokenGrantResult {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
  scope: string;
}

export class PasswordGrantUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: PasswordGrantInput): Promise<TokenGrantResult> {
    const tenant = await this.context.repositories.tenants.findBySlug(input.tenantSlug.trim().toLowerCase());

    if (!tenant || tenant.status !== 'active') {
      this.context.metrics.loginCounter.inc({ outcome: 'failure' });
      throw unauthorized();
    }

    const user = await this.context.repositories.users.findByEmail(
      tenant.id,
      normalizeEmail(input.username)
    );

    if (!user || user.status !== 'active') {
      await this.recordFailedLogin(tenant.id, input);
      this.context.metrics.loginCounter.inc({ outcome: 'failure' });
      throw unauthorized();
    }

    const verified = await this.context.passwordService.verify(input.password, user.passwordHash);

    if (!verified) {
      await this.recordFailedLogin(tenant.id, input, user.id);
      this.context.metrics.loginCounter.inc({ outcome: 'failure' });
      throw unauthorized();
    }

    return this.context.database.withTransaction(async (client) => {
      const roles = await this.context.repositories.users.listRoles(user.id, client);
      const sessionId = randomUUID();
      const familyId = randomUUID();
      const refreshToken = this.context.opaqueTokenService.generate();
      const refreshTokenFingerprint = this.context.opaqueTokenService.fingerprint(refreshToken);

      const accessToken = this.context.accessTokenService.issueUserToken({
        email: user.email,
        roles,
        scopes: ['openid', 'profile', 'email'],
        sessionId,
        tenantId: tenant.id,
        userId: user.id
      });

      await this.context.repositories.refreshTokens.create(
        {
          expiresAt: new Date(
            Date.now() + this.context.config.refreshTokenTtlSeconds * 1_000
          ),
          familyId,
          ipAddress: input.ipAddress,
          sessionId,
          tenantId: tenant.id,
          tokenHash: refreshTokenFingerprint,
          userAgent: input.userAgent,
          userId: user.id
        },
        client
      );

      await this.context.repositories.users.touchLastLogin(user.id, client);

      await this.context.repositories.auditLogs.append(
        {
          action: 'auth.password_grant_issued',
          actorId: user.id,
          actorType: 'user',
          aggregateId: user.id,
          aggregateType: 'user',
          ipAddress: input.ipAddress,
          payload: {
            sessionId
          },
          tenantId: tenant.id,
          userAgent: input.userAgent
        },
        client
      );

      this.context.metrics.loginCounter.inc({ outcome: 'success' });
      this.context.metrics.tokenCounter.inc({ grant_type: 'password', outcome: 'success' });

      return {
        accessToken,
        expiresIn: this.context.config.accessTokenTtlSeconds,
        refreshToken,
        scope: 'openid profile email'
      };
    });
  }

  private async recordFailedLogin(
    tenantId: string,
    input: PasswordGrantInput,
    userId?: string
  ): Promise<void> {
    try {
      await this.context.repositories.auditLogs.append({
        action: 'auth.password_grant_failed',
        actorId: userId ?? normalizeEmail(input.username),
        actorType: userId ? 'user' : 'anonymous',
        aggregateId: userId ?? null,
        aggregateType: 'user',
        ipAddress: input.ipAddress,
        payload: {
          username: normalizeEmail(input.username)
        },
        tenantId,
        userAgent: input.userAgent
      });
    } catch {
      // Audit logging failures should not leak credential validation behavior.
    }
  }
}
