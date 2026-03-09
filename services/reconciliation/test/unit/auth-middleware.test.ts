import { describe, expect, it } from 'vitest';

import { createRequireAuth } from '../../src/http/auth-middleware';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

describe('createRequireAuth', () => {
  it('accepts development headers that satisfy role and scope requirements', async () => {
    const fixture = createUnitTestContext();
    const handler = createRequireAuth(fixture.context, {
      roles: ['store_manager', 'tenant_admin'],
      scopes: ['reconciliation:write']
    }) as unknown as (request: unknown, reply: unknown, done: unknown) => Promise<void>;

    const request = {
      headers: {
        'x-dev-roles': 'store_manager',
        'x-dev-scopes': 'reconciliation:write',
        'x-dev-tenant-id': 'tenant-1'
      }
    };

    await expect(handler(request as never, {} as never, (() => undefined) as never)).resolves.toBeUndefined();
    expect((request as { principal?: { tenantId: string } }).principal?.tenantId).toBe('tenant-1');
  });

  it('rejects callers missing required scope or role', async () => {
    const fixture = createUnitTestContext();
    const handler = createRequireAuth(fixture.context, {
      roles: ['auditor'],
      scopes: ['reconciliation:read']
    }) as unknown as (request: unknown, reply: unknown, done: unknown) => Promise<void>;

    await expect(
      handler(
        {
          headers: {
            'x-dev-roles': 'store_manager',
            'x-dev-scopes': 'reconciliation:write',
            'x-dev-tenant-id': 'tenant-1'
          }
        } as never,
        {} as never,
        (() => undefined) as never
      )
    ).rejects.toBeInstanceOf(DomainError);
  });
});
