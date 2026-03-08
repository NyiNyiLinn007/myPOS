import { generateKeyPairSync } from 'crypto';

import { describe, expect, it } from 'vitest';

import { AccessTokenService } from '../../src/infra/access-token-service';
import { DomainError } from '../../src/domain/errors';
import { createTestConfig } from '../helpers/base-config';

describe('AccessTokenService', () => {
  it('issues and verifies a user token', () => {
    const service = new AccessTokenService(createTestConfig());
    const token = service.issueUserToken({
      email: 'admin@example.com',
      roles: ['tenant_admin'],
      scopes: ['openid', 'profile'],
      sessionId: 'session-1',
      tenantId: 'tenant-1',
      userId: 'user-1'
    });

    expect(service.verify(token)).toMatchObject({
      email: 'admin@example.com',
      roles: ['tenant_admin'],
      sessionId: 'session-1',
      sub: 'user-1',
      tenantId: 'tenant-1',
      tokenType: 'user'
    });
  });

  it('exposes discovery and jwks documents', () => {
    const config = createTestConfig();
    const service = new AccessTokenService(config);

    expect(service.getDiscoveryDocument(config.publicBaseUrl)).toMatchObject({
      issuer: config.jwtIssuer,
      token_endpoint: `${config.publicBaseUrl}/api/v1/oauth/token`
    });
    expect(service.getJwks().keys).toHaveLength(1);
  });

  it('issues a service token and preserves client claims', () => {
    const service = new AccessTokenService(createTestConfig());
    const token = service.issueServiceToken({
      clientId: 'edge-connector',
      scopes: ['device:control'],
      tenantId: 'tenant-1'
    });

    expect(service.verify(token)).toMatchObject({
      clientId: 'edge-connector',
      roles: ['service'],
      tokenType: 'service'
    });
  });

  it('rejects malformed access tokens', () => {
    const service = new AccessTokenService(createTestConfig());

    expect(() => service.verify('not-a-valid-jwt')).toThrow(DomainError);
  });

  it('can bootstrap from provided pem keys', () => {
    const keys = generateKeyPairSync('rsa', {
      modulusLength: 2048,
      privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
      publicKeyEncoding: { format: 'pem', type: 'spki' }
    });

    const service = new AccessTokenService(
      createTestConfig({
        privateKeyPemBase64: Buffer.from(keys.privateKey).toString('base64'),
        publicKeyPemBase64: Buffer.from(keys.publicKey).toString('base64')
      })
    );

    const token = service.issueUserToken({
      email: 'admin@example.com',
      roles: ['tenant_admin'],
      scopes: ['openid'],
      sessionId: 'session-1',
      tenantId: 'tenant-1',
      userId: 'user-1'
    });

    expect(service.verify(token).sub).toBe('user-1');
  });
});
