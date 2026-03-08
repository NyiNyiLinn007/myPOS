import { unauthorized } from '../domain/errors';

import type { ApplicationContext, RequestMetadata } from './context';
import type { TokenGrantResult } from './password-grant-use-case';

export interface RefreshTokenInput extends RequestMetadata {
  refreshToken: string;
}

export class RefreshTokenUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RefreshTokenInput): Promise<TokenGrantResult> {
    const fingerprint = this.context.opaqueTokenService.fingerprint(input.refreshToken);

    return this.context.database.withTransaction(async (client) => {
      const existingToken = await this.context.repositories.refreshTokens.findByFingerprintForUpdate(
        fingerprint,
        client
      );

      if (!existingToken) {
        this.context.metrics.tokenCounter.inc({
          grant_type: 'refresh_token',
          outcome: 'failure'
        });
        throw unauthorized('The supplied refresh token is invalid.');
      }

      if (
        existingToken.revokedAt ||
        existingToken.usedAt ||
        existingToken.expiresAt.getTime() <= Date.now()
      ) {
        await this.context.repositories.refreshTokens.revokeFamily(
          existingToken.familyId,
          'refresh_token_reuse_or_expired',
          client
        );
        this.context.metrics.tokenCounter.inc({
          grant_type: 'refresh_token',
          outcome: 'reused'
        });
        throw unauthorized('The refresh token has expired or was already used.');
      }

      const user = await this.context.repositories.users.findById(existingToken.userId, client);

      if (!user || user.status !== 'active') {
        await this.context.repositories.refreshTokens.revokeFamily(
          existingToken.familyId,
          'user_inactive',
          client
        );
        this.context.metrics.tokenCounter.inc({
          grant_type: 'refresh_token',
          outcome: 'failure'
        });
        throw unauthorized('The refresh token no longer maps to an active user.');
      }

      const roles = await this.context.repositories.users.listRoles(user.id, client);
      const replacementRefreshToken = this.context.opaqueTokenService.generate();
      const replacementFingerprint = this.context.opaqueTokenService.fingerprint(
        replacementRefreshToken
      );

      const replacementRecord = await this.context.repositories.refreshTokens.create(
        {
          expiresAt: new Date(
            Date.now() + this.context.config.refreshTokenTtlSeconds * 1_000
          ),
          familyId: existingToken.familyId,
          ipAddress: input.ipAddress,
          sessionId: existingToken.sessionId,
          tenantId: existingToken.tenantId,
          tokenHash: replacementFingerprint,
          userAgent: input.userAgent,
          userId: existingToken.userId
        },
        client
      );

      await this.context.repositories.refreshTokens.markUsed(
        existingToken.id,
        replacementRecord.id,
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'auth.refresh_token_rotated',
          actorId: user.id,
          actorType: 'user',
          aggregateId: user.id,
          aggregateType: 'user',
          ipAddress: input.ipAddress,
          payload: {
            newTokenId: replacementRecord.id,
            oldTokenId: existingToken.id,
            sessionId: existingToken.sessionId
          },
          tenantId: existingToken.tenantId,
          userAgent: input.userAgent
        },
        client
      );

      const accessToken = this.context.accessTokenService.issueUserToken({
        email: user.email,
        roles,
        scopes: ['openid', 'profile', 'email'],
        sessionId: existingToken.sessionId,
        tenantId: existingToken.tenantId,
        userId: user.id
      });

      this.context.metrics.tokenCounter.inc({
        grant_type: 'refresh_token',
        outcome: 'success'
      });

      return {
        accessToken,
        expiresIn: this.context.config.accessTokenTtlSeconds,
        refreshToken: replacementRefreshToken,
        scope: 'openid profile email'
      };
    });
  }
}
