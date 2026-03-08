import { describe, expect, it } from 'vitest';

import { RefreshTokenUseCase } from '../../src/application/refresh-token-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

describe('RefreshTokenUseCase', () => {
  it('rotates a refresh token and marks the original as used', async () => {
    const { context, passwordService, refreshTokens, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });
    await users.assignRoles(user.id, tenant.id, ['cashier']);

    const refreshToken = context.opaqueTokenService.generate();
    const record = await refreshTokens.create({
      expiresAt: new Date(Date.now() + 60_000),
      familyId: 'family-1',
      ipAddress: null,
      sessionId: 'session-1',
      tenantId: tenant.id,
      tokenHash: context.opaqueTokenService.fingerprint(refreshToken),
      userAgent: null,
      userId: user.id
    });

    const useCase = new RefreshTokenUseCase(context);
    const result = await useCase.execute({
      ipAddress: null,
      refreshToken
      ,
      userAgent: null
    });

    expect(result.refreshToken).toBeTruthy();
    expect(refreshTokens.items.get(record.id)?.usedAt).toBeInstanceOf(Date);
  });

  it('revokes a token family when a token is reused', async () => {
    const { context, passwordService, refreshTokens, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });
    await users.assignRoles(user.id, tenant.id, ['cashier']);

    const refreshToken = context.opaqueTokenService.generate();
    const record = await refreshTokens.create({
      expiresAt: new Date(Date.now() + 60_000),
      familyId: 'family-1',
      ipAddress: null,
      sessionId: 'session-1',
      tenantId: tenant.id,
      tokenHash: context.opaqueTokenService.fingerprint(refreshToken),
      userAgent: null,
      userId: user.id
    });
    record.usedAt = new Date();

    const useCase = new RefreshTokenUseCase(context);

    await expect(
      useCase.execute({
        ipAddress: null,
        refreshToken
        ,
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);

    expect(refreshTokens.items.get(record.id)?.revocationReason).toBe('refresh_token_reuse_or_expired');
  });

  it('rejects unknown refresh tokens', async () => {
    const { context } = createUnitTestContext();
    const useCase = new RefreshTokenUseCase(context);

    await expect(
      useCase.execute({
        ipAddress: null,
        refreshToken: 'missing-token',
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects refresh tokens for inactive users', async () => {
    const { context, passwordService, refreshTokens, tenants, users } = createUnitTestContext();
    const tenant = await tenants.create({ name: 'Demo Tenant', slug: 'demo' });
    const passwordHash = await passwordService.hash('correct horse battery staple');
    const user = await users.create({
      email: 'cashier@example.com',
      familyName: 'User',
      givenName: 'Cashier',
      passwordHash,
      tenantId: tenant.id
    });
    user.status = 'disabled';
    await users.assignRoles(user.id, tenant.id, ['cashier']);

    const refreshToken = context.opaqueTokenService.generate();
    await refreshTokens.create({
      expiresAt: new Date(Date.now() + 60_000),
      familyId: 'family-1',
      ipAddress: null,
      sessionId: 'session-1',
      tenantId: tenant.id,
      tokenHash: context.opaqueTokenService.fingerprint(refreshToken),
      userAgent: null,
      userId: user.id
    });

    const useCase = new RefreshTokenUseCase(context);

    await expect(
      useCase.execute({
        ipAddress: null,
        refreshToken,
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
