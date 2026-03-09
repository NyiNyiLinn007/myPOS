import { generateKeyPairSync } from 'crypto';

import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';

import { DomainError } from '../../src/domain/errors';
import { TokenVerifier } from '../../src/infra/token-verifier';

import { createTestConfig } from '../helpers/base-config';

describe('TokenVerifier', () => {
  it('verifies RS256 bearer tokens', () => {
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
        scope: 'notifications:write notifications:read',
        tenant_id: 'tenant-1',
        token_type: 'service'
      },
      keys.privateKey,
      {
        algorithm: 'RS256',
        audience: config.authJwtAudience,
        issuer: config.authJwtIssuer,
        subject: 'service-1'
      }
    );

    const verifier = new TokenVerifier(config);

    expect(verifier.verifyAuthorizationHeader(`Bearer ${token}`)).toMatchObject({
      sub: 'service-1',
      tenantId: 'tenant-1',
      tokenType: 'service'
    });
  });

  it('supports development headers when enabled', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(
      verifier.fromDevHeaders({
        'x-dev-roles': 'tenant_admin,service',
        'x-dev-scopes': 'notifications:read,notifications:write',
        'x-dev-sub': 'dev-service',
        'x-dev-tenant-id': 'tenant-1',
        'x-dev-token-type': 'service'
      })
    ).toMatchObject({
      roles: ['tenant_admin', 'service'],
      scopes: ['notifications:read', 'notifications:write'],
      tokenType: 'service'
    });
  });

  it('rejects invalid tokens and disabled development auth', () => {
    const verifier = new TokenVerifier(createTestConfig({ allowInsecureDevAuth: false }));

    expect(() => verifier.verifyAuthorizationHeader(undefined)).toThrow(DomainError);
    expect(() => verifier.verifyAuthorizationHeader('Basic abc123')).toThrow(DomainError);
    expect(() => verifier.verifyAuthorizationHeader('Bearer invalid-token')).toThrow(DomainError);
    expect(() =>
      verifier.fromDevHeaders({
        'x-dev-tenant-id': 'tenant-1'
      })
    ).toThrow(DomainError);
  });

  it('requires tenant headers for development auth and configured public keys for jwt verification', () => {
    const devVerifier = new TokenVerifier(createTestConfig());

    expect(() => devVerifier.fromDevHeaders({})).toThrow(DomainError);
    expect(() =>
      new TokenVerifier(
        createTestConfig({
          allowInsecureDevAuth: false,
          authJwtPublicKeyPemBase64: undefined
        })
      ).verifyAuthorizationHeader('Bearer token')
    ).toThrow(DomainError);
  });
});
