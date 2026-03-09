import { generateKeyPairSync } from 'crypto';

import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';

import { TokenVerifier } from '../../src/infra/token-verifier';

import { createTestConfig } from '../helpers/base-config';

describe('TokenVerifier', () => {
  it('accepts valid RS256 bearer tokens', () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048
    });
    const verifier = new TokenVerifier(
      createTestConfig({
        authJwtPublicKeyPemBase64: Buffer.from(
          publicKey.export({ format: 'pem', type: 'spki' }).toString()
        ).toString('base64')
      })
    );

    const token = jwt.sign(
      {
        roles: ['platform_admin'],
        scope: 'gateway:read payments:read',
        tenant_id: '11111111-1111-1111-1111-111111111111',
        token_type: 'service'
      },
      privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
      {
        algorithm: 'RS256',
        audience: 'enterprise-pos',
        expiresIn: '5m',
        issuer: 'enterprise-pos-auth',
        subject: 'service-account'
      }
    );

    expect(verifier.verifyAuthorizationHeader(`Bearer ${token}`)).toEqual({
      roles: ['platform_admin'],
      scopes: ['gateway:read', 'payments:read'],
      sub: 'service-account',
      tenantId: '11111111-1111-1111-1111-111111111111',
      tokenType: 'service'
    });
  });

  it('rejects bearer tokens when public key verification is not configured', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(() => verifier.verifyAuthorizationHeader('Bearer token')).toThrowError(
      /not configured/
    );
  });

  it('rejects missing or malformed authorization headers', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(() => verifier.verifyAuthorizationHeader(undefined)).toThrowError(/bearer token/i);
    expect(() => verifier.verifyAuthorizationHeader('Basic abc123')).toThrowError(/bearer token/i);
  });

  it('rejects invalid bearer tokens when signature verification fails', () => {
    const { publicKey } = generateKeyPairSync('rsa', {
      modulusLength: 2048
    });
    const verifier = new TokenVerifier(
      createTestConfig({
        authJwtPublicKeyPemBase64: Buffer.from(
          publicKey.export({ format: 'pem', type: 'spki' }).toString()
        ).toString('base64')
      })
    );

    expect(() => verifier.verifyAuthorizationHeader('Bearer definitely-not-a-jwt')).toThrowError(
      /invalid or expired/
    );
  });

  it('builds principals from development headers with defaults', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(
      verifier.fromDevHeaders({
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
      })
    ).toEqual({
      roles: ['tenant_admin'],
      scopes: ['gateway:read'],
      sub: 'dev-user',
      tenantId: '11111111-1111-1111-1111-111111111111',
      tokenType: 'user'
    });
  });

  it('builds principals from explicit development header values', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(
      verifier.fromDevHeaders({
        'x-dev-roles': 'cashier, store_manager',
        'x-dev-scopes': 'orders:write, orders:read',
        'x-dev-sub': 'terminal-1',
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111',
        'x-dev-token-type': 'service'
      })
    ).toEqual({
      roles: ['cashier', 'store_manager'],
      scopes: ['orders:write', 'orders:read'],
      sub: 'terminal-1',
      tenantId: '11111111-1111-1111-1111-111111111111',
      tokenType: 'service'
    });
  });

  it('requires a tenant id when development auth headers are used', () => {
    const verifier = new TokenVerifier(createTestConfig());

    expect(() => verifier.fromDevHeaders({})).toThrowError(/x-dev-tenant-id/);
  });

  it('rejects development headers when insecure auth is disabled', () => {
    const verifier = new TokenVerifier(
      createTestConfig({
        allowInsecureDevAuth: false
      })
    );

    expect(() =>
      verifier.fromDevHeaders({
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
      })
    ).toThrowError(/disabled/);
  });
});
