import { forbidden, unauthorized } from '../domain/errors';

import type { ApplicationContext, RequestMetadata } from './context';
import type { TokenGrantResult } from './password-grant-use-case';

export interface ClientCredentialsInput extends RequestMetadata {
  clientId: string;
  clientSecret: string;
  scope?: string | undefined;
}

export class ClientCredentialsUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ClientCredentialsInput): Promise<TokenGrantResult> {
    const client = await this.context.repositories.oauthClients.findByClientId(input.clientId);

    if (!client || client.status !== 'active') {
      this.context.metrics.tokenCounter.inc({
        grant_type: 'client_credentials',
        outcome: 'failure'
      });
      throw unauthorized('The client credentials are invalid.');
    }

    const verified = await this.context.passwordService.verify(
      input.clientSecret,
      client.clientSecretHash
    );

    if (!verified) {
      this.context.metrics.tokenCounter.inc({
        grant_type: 'client_credentials',
        outcome: 'failure'
      });
      throw unauthorized('The client credentials are invalid.');
    }

    const requestedScopes = (input.scope ?? '')
      .split(' ')
      .map((scope) => scope.trim())
      .filter(Boolean);

    const grantedScopes =
      requestedScopes.length === 0
        ? client.scopes
        : requestedScopes.filter((scope) => client.scopes.includes(scope));

    if (requestedScopes.length > 0 && grantedScopes.length !== requestedScopes.length) {
      this.context.metrics.tokenCounter.inc({
        grant_type: 'client_credentials',
        outcome: 'denied'
      });
      throw forbidden('One or more requested scopes are not allowed for this client.');
    }

    const accessToken = this.context.accessTokenService.issueServiceToken({
      clientId: client.clientId,
      scopes: grantedScopes,
      tenantId: client.tenantId
    });

    await this.context.repositories.auditLogs.append({
      action: 'auth.client_credentials_issued',
      actorId: client.clientId,
      actorType: 'service',
      aggregateId: client.id,
      aggregateType: 'oauth_client',
      ipAddress: input.ipAddress,
      payload: {
        scopes: grantedScopes
      },
      tenantId: client.tenantId,
      userAgent: input.userAgent
    });

    this.context.metrics.tokenCounter.inc({
      grant_type: 'client_credentials',
      outcome: 'success'
    });

    return {
      accessToken,
      expiresIn: this.context.config.accessTokenTtlSeconds,
      scope: grantedScopes.join(' ')
    };
  }
}
