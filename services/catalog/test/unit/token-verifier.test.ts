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
        scope: 'catalog:write inventory:write',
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
        'x-dev-scopes': 'catalog:read,inventory:read',
        'x-dev-sub': 'dev-user',
        'x-dev-tenant-id': 'tenant-1'
      })
    ).toMatchObject({
      roles: ['store_manager', 'cashier'],
      scopes: ['catalog:read', 'inventory:read'],
      sub: 'dev-user'
    });
  });

  it('rejects missing dev headers when jwt auth is unavailable', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(() => verifier.fromDevHeaders({})).toThrow(DomainError);
  });

  it('rejects malformed bearer tokens', () => {
    const verifier = new TokenVerifier(
      createTestConfig({
        allowInsecureDevAuth: false,
        authJwtPublicKeyPemBase64: Buffer.from('invalid').toString('base64')
      })
    );

    expect(() => verifier.verifyAuthorizationHeader('Bearer invalid-token')).toThrow(DomainError);
  });

  it('rejects missing bearer headers', () => {
    const verifier = new TokenVerifier(
      createTestConfig({
        allowInsecureDevAuth: false,
        authJwtPublicKeyPemBase64: Buffer.from('not-used').toString('base64')
      })
    );

    expect(() => verifier.verifyAuthorizationHeader(undefined)).toThrow(DomainError);
  });

  it('rejects dev auth when disabled', () => {
    const verifier = new TokenVerifier(
      createTestConfig({
        allowInsecureDevAuth: false
      })
    );

    expect(() =>
      verifier.fromDevHeaders({
        'x-dev-tenant-id': 'tenant-1'
      })
    ).toThrow(DomainError);
  });

  it('rejects jwt verification when no public key is configured', () => {
    const verifier = new TokenVerifier(
      createTestConfig({
        allowInsecureDevAuth: false
      })
    );

    expect(() => verifier.verifyAuthorizationHeader('Bearer anything')).toThrow(DomainError);
  });
});
