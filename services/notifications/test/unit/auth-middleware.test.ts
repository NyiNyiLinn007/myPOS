import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import { DomainError } from '../../src/domain/errors';
import { createRequireAuth } from '../../src/http/auth-middleware';

import { createUnitTestContext } from '../helpers/fakes';

const invoke = async (handler: ReturnType<typeof createRequireAuth>, request: FastifyRequest) =>
  (
    handler as unknown as (
      this: FastifyInstance,
      request: FastifyRequest,
      reply: FastifyReply,
      done: () => void
    ) => Promise<void>
  ).call({} as FastifyInstance, request, {} as FastifyReply, () => undefined);

describe('createRequireAuth', () => {
  it('attaches the verified principal to the request', async () => {
    const fixture = createUnitTestContext();
    const requireAuth = createRequireAuth(fixture.context, {
      roles: ['tenant_admin'],
      scopes: ['notifications:write']
    });
    const request = {
      headers: {
        'x-dev-tenant-id': 'tenant-1'
      }
    } as unknown as FastifyRequest;

    await invoke(requireAuth, request);

    expect(request.principal).toMatchObject({
      tenantId: 'tenant-1',
      roles: ['tenant_admin']
    });
  });

  it('rejects callers missing the required scope or role', async () => {
    const fixture = createUnitTestContext();
    const missingScope = createRequireAuth(fixture.context, {
      roles: ['tenant_admin'],
      scopes: ['notifications:write']
    });
    const missingRole = createRequireAuth(fixture.context, {
      roles: ['service'],
      scopes: ['notifications:read']
    });

    await expect(
      invoke(
        missingScope,
        {
          headers: {
            'x-dev-roles': 'tenant_admin',
            'x-dev-scopes': 'notifications:read',
            'x-dev-tenant-id': 'tenant-1'
          }
        } as unknown as FastifyRequest
      )
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      invoke(
        missingRole,
        {
          headers: {
            'x-dev-roles': 'auditor',
            'x-dev-scopes': 'notifications:read',
            'x-dev-tenant-id': 'tenant-1'
          }
        } as unknown as FastifyRequest
      )
    ).rejects.toBeInstanceOf(DomainError);
  });
});
