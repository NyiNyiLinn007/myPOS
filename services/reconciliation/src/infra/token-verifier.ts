import jwt from 'jsonwebtoken';

import type { AppConfig } from '../config/env';
import { unauthorized } from '../domain/errors';
import type { ReconciliationPrincipal } from '../domain/models';

export class TokenVerifier {
  private readonly audience: string;
  private readonly issuer: string;
  private readonly publicKeyPem: string | undefined;
  private readonly allowInsecureDevAuth: boolean;

  public constructor(
    config: Pick<
      AppConfig,
      | 'allowInsecureDevAuth'
      | 'authJwtAudience'
      | 'authJwtIssuer'
      | 'authJwtPublicKeyPemBase64'
    >
  ) {
    this.allowInsecureDevAuth = config.allowInsecureDevAuth;
    this.audience = config.authJwtAudience;
    this.issuer = config.authJwtIssuer;
    this.publicKeyPem = config.authJwtPublicKeyPemBase64
      ? Buffer.from(config.authJwtPublicKeyPemBase64, 'base64').toString('utf8')
      : undefined;
  }

  public verifyAuthorizationHeader(
    authorizationHeader: string | undefined
  ): ReconciliationPrincipal {
    if (!authorizationHeader || !authorizationHeader.startsWith('Bearer ')) {
      throw unauthorized('A bearer token is required.');
    }

    if (!this.publicKeyPem) {
      throw unauthorized('JWT verification is not configured for this environment.');
    }

    try {
      const verified = jwt.verify(authorizationHeader.slice('Bearer '.length), this.publicKeyPem, {
        algorithms: ['RS256'],
        audience: this.audience,
        issuer: this.issuer
      }) as jwt.JwtPayload & {
        tenant_id: string;
        roles?: string[];
        scope?: string;
        token_type?: 'user' | 'service';
      };

      return {
        roles: verified.roles ?? [],
        scopes: typeof verified.scope === 'string' ? verified.scope.split(' ').filter(Boolean) : [],
        sub: String(verified.sub),
        tenantId: verified.tenant_id,
        tokenType: verified.token_type === 'service' ? 'service' : 'user'
      };
    } catch {
      throw unauthorized('The supplied access token is invalid or expired.');
    }
  }

  public fromDevHeaders(headers: Record<string, unknown>): ReconciliationPrincipal {
    if (!this.allowInsecureDevAuth) {
      throw unauthorized('Development header authentication is disabled.');
    }

    const tenantId = typeof headers['x-dev-tenant-id'] === 'string' ? headers['x-dev-tenant-id'] : null;

    if (!tenantId) {
      throw unauthorized('x-dev-tenant-id is required when development auth is used.');
    }

    const scopes =
      typeof headers['x-dev-scopes'] === 'string'
        ? headers['x-dev-scopes'].split(',').map((value) => value.trim()).filter(Boolean)
        : ['reconciliation:write', 'reconciliation:read'];

    const roles =
      typeof headers['x-dev-roles'] === 'string'
        ? headers['x-dev-roles'].split(',').map((value) => value.trim()).filter(Boolean)
        : ['tenant_admin'];

    return {
      roles,
      scopes,
      sub: typeof headers['x-dev-sub'] === 'string' ? headers['x-dev-sub'] : 'dev-user',
      tenantId,
      tokenType: headers['x-dev-token-type'] === 'service' ? 'service' : 'user'
    };
  }
}
