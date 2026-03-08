import { generateKeyPairSync } from 'crypto';

import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';

import { DomainError } from '../../src/domain/errors';
import { TokenVerifier } from '../../src/infra/token-verifier';

import { createTestConfig } from '../helpers/base-config';

describe('TokenVerifier', () => {
  it('verifies jwt access tokens', () => {
    const keys = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
      publicKeyEncoding: { format: 'pem', type: 'spki' }
    });
    const config = createTestConfig({
      allowInsecureDevAuth: false,
      authJwtPublicKeyPemBase64: Buffer.from(keys.publicKey).toString('base64')
    });
    const token = jwt.sign(
      {
        roles: ['tenant_admin'],
        scope: 'payments:write payments:read',
        tenant_id: 'tenant-1',
        token_type: 'user'
      },
      keys.privateKey,
      {
        algorithm: 'RS256',
        audience: config.authJwtAudience,
        issuer: config.authJwtIssuer,
        subject: 'user-1'
      }
    );

    const verifier = new TokenVerifier(config);

    expect(verifier.verifyAuthorizationHeader(`Bearer ${token}`)).toMatchObject({
      sub: 'user-1',
      tenantId: 'tenant-1'
    });
  });

  it('supports development headers when enabled', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(
      verifier.fromDevHeaders({
        'x-dev-roles': 'store_manager,cashier',
        'x-dev-scopes': 'payments:read,payments:write',
        'x-dev-sub': 'dev-user',
        'x-dev-tenant-id': 'tenant-1',
        'x-dev-token-type': 'service'
      })
    ).toMatchObject({
      roles: ['store_manager', 'cashier'],
      tokenType: 'service'
    });
  });

  it('rejects missing, malformed, and invalid tokens', () => {
    const verifier = new TokenVerifier(createTestConfig({ allowInsecureDevAuth: false }));

    expect(() => verifier.verifyAuthorizationHeader(undefined)).toThrow(DomainError);
    expect(() => verifier.verifyAuthorizationHeader('Basic abc123')).toThrow(DomainError);
    expect(() => verifier.verifyAuthorizationHeader('Bearer invalid-token')).toThrow(DomainError);
  });

  it('rejects missing configuration or disabled development auth', () => {
    expect(() =>
      new TokenVerifier(
        createTestConfig({
          allowInsecureDevAuth: false,
          authJwtPublicKeyPemBase64: undefined
        })
      ).verifyAuthorizationHeader('Bearer token')
    ).toThrow(DomainError);

    expect(() =>
      new TokenVerifier(createTestConfig({ allowInsecureDevAuth: false })).fromDevHeaders({
        'x-dev-tenant-id': 'tenant-1'
      })
    ).toThrow(DomainError);
  });

  it('requires a tenant header for development auth', () => {
    const verifier = new TokenVerifier(createTestConfig());
    expect(() => verifier.fromDevHeaders({})).toThrow(DomainError);
  });

  it('applies default roles, scopes, and user token type for development auth', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(
      verifier.fromDevHeaders({
        'x-dev-tenant-id': 'tenant-1'
      })
    ).toMatchObject({
      roles: ['tenant_admin'],
      scopes: ['payments:write', 'payments:read'],
      tokenType: 'user'
    });
  });
});
