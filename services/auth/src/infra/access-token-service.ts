import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync } from 'crypto';

import jwt, { type JwtPayload } from 'jsonwebtoken';
import { pem2jwk, type JsonWebKey } from 'pem-jwk';

import type { AppConfig } from '../config/env';
import { unauthorized } from '../domain/errors';
import type { AuthPrincipal, RoleName } from '../domain/models';

interface UserTokenInput {
  userId: string;
  tenantId: string;
  email: string;
  roles: RoleName[];
  scopes: string[];
  sessionId: string;
}

interface ServiceTokenInput {
  clientId: string;
  tenantId: string;
  scopes: string[];
}

interface TokenClaims extends JwtPayload {
  tenant_id: string;
  roles: RoleName[];
  scope: string;
  token_type: 'user' | 'service';
  session_id?: string;
  client_id?: string;
  email?: string;
}

export class AccessTokenService {
  private readonly issuer: string;
  private readonly audience: string;
  private readonly expiresInSeconds: number;
  private readonly kid: string;
  private readonly privateKeyPem: string;
  private readonly publicKeyPem: string;
  private readonly jwk: JsonWebKey;

  public constructor(config: Pick<
    AppConfig,
    | 'accessTokenTtlSeconds'
    | 'jwtAudience'
    | 'jwtIssuer'
    | 'nodeEnv'
    | 'privateKeyPemBase64'
    | 'publicKeyPemBase64'
  >) {
    const keys = this.resolveKeys(config.privateKeyPemBase64, config.publicKeyPemBase64);
    this.audience = config.jwtAudience;
    this.expiresInSeconds = config.accessTokenTtlSeconds;
    this.issuer = config.jwtIssuer;
    this.privateKeyPem = keys.privateKeyPem;
    this.publicKeyPem = keys.publicKeyPem;
    this.kid = createHash('sha256').update(this.publicKeyPem).digest('base64url');
    this.jwk = {
      ...pem2jwk(this.publicKeyPem),
      alg: 'RS256',
      kid: this.kid,
      use: 'sig'
    };
  }

  public issueUserToken(input: UserTokenInput): string {
    return jwt.sign(
      {
        email: input.email,
        roles: input.roles,
        scope: input.scopes.join(' '),
        session_id: input.sessionId,
        tenant_id: input.tenantId,
        token_type: 'user'
      },
      this.privateKeyPem,
      {
        algorithm: 'RS256',
        audience: this.audience,
        expiresIn: this.expiresInSeconds,
        issuer: this.issuer,
        keyid: this.kid,
        subject: input.userId
      }
    );
  }

  public issueServiceToken(input: ServiceTokenInput): string {
    return jwt.sign(
      {
        client_id: input.clientId,
        roles: ['service'] as RoleName[],
        scope: input.scopes.join(' '),
        tenant_id: input.tenantId,
        token_type: 'service'
      },
      this.privateKeyPem,
      {
        algorithm: 'RS256',
        audience: this.audience,
        expiresIn: this.expiresInSeconds,
        issuer: this.issuer,
        keyid: this.kid,
        subject: `client:${input.clientId}`
      }
    );
  }

  public verify(token: string): AuthPrincipal {
    try {
      const verified = jwt.verify(token, this.publicKeyPem, {
        algorithms: ['RS256'],
        audience: this.audience,
        issuer: this.issuer
      }) as TokenClaims;

      const principal: AuthPrincipal = {
        roles: verified.roles ?? [],
        scopes: typeof verified.scope === 'string' ? verified.scope.split(' ').filter(Boolean) : [],
        sub: String(verified.sub),
        tenantId: verified.tenant_id,
        tokenType: verified.token_type
      };

      if (verified.client_id) {
        principal.clientId = verified.client_id;
      }

      if (verified.email) {
        principal.email = verified.email;
      }

      if (verified.session_id) {
        principal.sessionId = verified.session_id;
      }

      return principal;
    } catch {
      throw unauthorized('The supplied access token is invalid or expired.');
    }
  }

  public getJwks(): { keys: JsonWebKey[] } {
    return { keys: [this.jwk] };
  }

  public getDiscoveryDocument(baseUrl: string): Record<string, unknown> {
    return {
      grant_types_supported: ['password', 'refresh_token', 'client_credentials'],
      id_token_signing_alg_values_supported: ['RS256'],
      issuer: this.issuer,
      jwks_uri: `${baseUrl}/api/v1/oidc/.well-known/jwks.json`,
      response_types_supported: ['token'],
      scopes_supported: ['openid', 'profile', 'email'],
      subject_types_supported: ['public'],
      token_endpoint: `${baseUrl}/api/v1/oauth/token`,
      token_endpoint_auth_methods_supported: ['client_secret_post'],
      userinfo_endpoint: `${baseUrl}/api/v1/oidc/userinfo`
    };
  }

  private resolveKeys(
    privateKeyPemBase64?: string,
    publicKeyPemBase64?: string
  ): { privateKeyPem: string; publicKeyPem: string } {
    if (privateKeyPemBase64 && publicKeyPemBase64) {
      return {
        privateKeyPem: Buffer.from(privateKeyPemBase64, 'base64').toString('utf8'),
        publicKeyPem: Buffer.from(publicKeyPemBase64, 'base64').toString('utf8')
      };
    }

    const generatedKeys = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
      publicKeyEncoding: { format: 'pem', type: 'spki' }
    });

    createPrivateKey(generatedKeys.privateKey);
    createPublicKey(generatedKeys.publicKey);

    return {
      privateKeyPem: generatedKeys.privateKey,
      publicKeyPem: generatedKeys.publicKey
    };
  }
}
