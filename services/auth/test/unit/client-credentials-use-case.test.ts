import { describe, expect, it } from 'vitest';

import { ClientCredentialsUseCase } from '../../src/application/client-credentials-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

describe('ClientCredentialsUseCase', () => {
  it('issues a service token for a valid oauth client', async () => {
    const { context, oauthClients, passwordService } = createUnitTestContext();
    const hashedSecret = await passwordService.hash('super-secret-client-value');

    await oauthClients.create({
      clientId: 'edge-connector',
      clientSecretHash: hashedSecret,
      scopes: ['device:control', 'payments:authorize'],
      tenantId: 'tenant-1'
    });

    const useCase = new ClientCredentialsUseCase(context);
    const result = await useCase.execute({
      clientId: 'edge-connector',
      clientSecret: 'super-secret-client-value',
      ipAddress: null,
      scope: 'device:control',
      userAgent: null
    });

    const principal = context.accessTokenService.verify(result.accessToken);

    expect(principal.tokenType).toBe('service');
    expect(principal.clientId).toBe('edge-connector');
    expect(result.scope).toBe('device:control');
  });

  it('rejects invalid client secrets', async () => {
    const { context, oauthClients, passwordService } = createUnitTestContext();
    const hashedSecret = await passwordService.hash('super-secret-client-value');

    await oauthClients.create({
      clientId: 'edge-connector',
      clientSecretHash: hashedSecret,
      scopes: ['device:control'],
      tenantId: 'tenant-1'
    });

    const useCase = new ClientCredentialsUseCase(context);

    await expect(
      useCase.execute({
        clientId: 'edge-connector',
        clientSecret: 'wrong-secret-value',
        ipAddress: null,
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects disallowed scopes', async () => {
    const { context, oauthClients, passwordService } = createUnitTestContext();
    const hashedSecret = await passwordService.hash('super-secret-client-value');

    await oauthClients.create({
      clientId: 'edge-connector',
      clientSecretHash: hashedSecret,
      scopes: ['device:control'],
      tenantId: 'tenant-1'
    });

    const useCase = new ClientCredentialsUseCase(context);

    await expect(
      useCase.execute({
        clientId: 'edge-connector',
        clientSecret: 'super-secret-client-value',
        ipAddress: null,
        scope: 'payments:authorize',
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('defaults to the full allowed scope set when none is requested', async () => {
    const { context, oauthClients, passwordService } = createUnitTestContext();
    const hashedSecret = await passwordService.hash('super-secret-client-value');

    await oauthClients.create({
      clientId: 'edge-connector',
      clientSecretHash: hashedSecret,
      scopes: ['device:control', 'payments:authorize'],
      tenantId: 'tenant-1'
    });

    const useCase = new ClientCredentialsUseCase(context);
    const result = await useCase.execute({
      clientId: 'edge-connector',
      clientSecret: 'super-secret-client-value',
      ipAddress: null,
      userAgent: null
    });

    expect(result.scope).toBe('device:control payments:authorize');
  });

  it('rejects inactive clients', async () => {
    const { context, oauthClients, passwordService } = createUnitTestContext();
    const client = await oauthClients.create({
      clientId: 'edge-connector',
      clientSecretHash: await passwordService.hash('super-secret-client-value'),
      scopes: ['device:control'],
      tenantId: 'tenant-1'
    });
    client.status = 'disabled';

    const useCase = new ClientCredentialsUseCase(context);

    await expect(
      useCase.execute({
        clientId: 'edge-connector',
        clientSecret: 'super-secret-client-value',
        ipAddress: null,
        userAgent: null
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
