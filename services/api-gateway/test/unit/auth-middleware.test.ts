import { describe, expect, it } from 'vitest';

import { forbidden } from '../../src/domain/errors';
import { attachPrincipal, createRequireGatewayAuth } from '../../src/http/auth-middleware';

import { createUnitTestContext } from '../helpers/fakes';

describe('gateway auth middleware', () => {
  it('attaches a verified bearer-token principal', async () => {
    const { context, tokenVerifier } = createUnitTestContext();
    const request = {
      headers: {
        authorization: 'Bearer signed-token'
      }
    } as unknown as Parameters<ReturnType<typeof attachPrincipal>>[0];

    await attachPrincipal(context).call({} as never, request, {} as never, {} as never);

    expect(request.principal).toEqual(tokenVerifier.authorizationPrincipal);
    expect(tokenVerifier.authorizationHeaders).toEqual(['Bearer signed-token']);
  });

  it('falls back to development headers when authorization is absent', async () => {
    const { context, tokenVerifier } = createUnitTestContext();
    const request = {
      headers: {
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
      }
    } as unknown as Parameters<ReturnType<typeof attachPrincipal>>[0];

    await attachPrincipal(context).call({} as never, request, {} as never, {} as never);

    expect(request.principal).toEqual(tokenVerifier.devPrincipal);
    expect(tokenVerifier.devHeaderCalls).toHaveLength(1);
  });

  it('swallows verification failures for pass-through routes', async () => {
    const { context, tokenVerifier } = createUnitTestContext();
    tokenVerifier.authorizationError = forbidden('bad token');
    const request = {
      headers: {
        authorization: 'Bearer invalid-token'
      }
    } as unknown as Parameters<ReturnType<typeof attachPrincipal>>[0];

    await attachPrincipal(context).call({} as never, request, {} as never, {} as never);

    expect(request.principal).toBeUndefined();
  });

  it('requires matching scope and role for gateway admin routes', async () => {
    const { context } = createUnitTestContext();
    const request = {
      headers: {
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
      }
    } as unknown as Parameters<ReturnType<typeof createRequireGatewayAuth>>[0];

    await createRequireGatewayAuth(context, {
      roles: ['tenant_admin'],
      scopes: ['gateway:read']
    }).call({} as never, request, {} as never, {} as never);

    expect(request.principal?.sub).toBe('dev-user');
  });

  it('accepts callers when no gateway requirements are declared', async () => {
    const { context } = createUnitTestContext();
    const request = {
      headers: {
        authorization: 'Bearer signed-token'
      }
    } as unknown as Parameters<ReturnType<typeof createRequireGatewayAuth>>[0];

    await createRequireGatewayAuth(context, {
      roles: [],
      scopes: []
    }).call({} as never, request, {} as never, {} as never);

    expect(request.principal?.sub).toBe('auth-user');
  });

  it('rejects callers that do not satisfy the gateway requirements', async () => {
    const { context, tokenVerifier } = createUnitTestContext();
    tokenVerifier.devPrincipal = {
      ...tokenVerifier.devPrincipal,
      roles: ['cashier'],
      scopes: ['orders:read']
    };
    const request = {
      headers: {
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
      }
    } as unknown as Parameters<ReturnType<typeof createRequireGatewayAuth>>[0];

    await expect(
      createRequireGatewayAuth(context, {
        roles: ['tenant_admin'],
        scopes: ['gateway:read']
      }).call({} as never, request, {} as never, {} as never)
    ).rejects.toMatchObject({
      code: 'forbidden',
      statusCode: 403
    });
  });

  it('rejects callers that have the scope but miss the required role', async () => {
    const { context, tokenVerifier } = createUnitTestContext();
    tokenVerifier.devPrincipal = {
      ...tokenVerifier.devPrincipal,
      roles: ['cashier'],
      scopes: ['gateway:read']
    };
    const request = {
      headers: {
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
      }
    } as unknown as Parameters<ReturnType<typeof createRequireGatewayAuth>>[0];

    await expect(
      createRequireGatewayAuth(context, {
        roles: ['tenant_admin'],
        scopes: ['gateway:read']
      }).call({} as never, request, {} as never, {} as never)
    ).rejects.toMatchObject({
      code: 'forbidden',
      statusCode: 403,
      message: 'The caller is missing a required role.'
    });
  });
});
