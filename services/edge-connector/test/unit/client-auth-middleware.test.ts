import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { describe, expect, it } from 'vitest';

import { createRequireClientToken } from '../../app/http/client-auth-middleware';
import { PairClientUseCase } from '../../app/application/pair-client-use-case';
import { DomainError } from '../../app/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const invoke = async (
  handler: ReturnType<typeof createRequireClientToken>,
  request: FastifyRequest
) =>
  (
    handler as unknown as (
      this: FastifyInstance,
      request: FastifyRequest,
      reply: FastifyReply,
      done: () => void
    ) => Promise<void>
  ).call({} as FastifyInstance, request, {} as FastifyReply, () => undefined);

describe('createRequireClientToken', () => {
  it('attaches the paired client to the request', async () => {
    const fixture = createUnitTestContext();
    const paired = await new PairClientUseCase(fixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: fixture.context.config.pairingCode
    });

    const request = {
      headers: {
        'x-edge-client-token': paired.clientToken
      }
    } as unknown as FastifyRequest;

    await invoke(createRequireClientToken(fixture.context, 'devices:read'), request);

    expect(request.edgeClient?.id).toBe(paired.client.id);
  });

  it('rejects missing or under-scoped client tokens', async () => {
    const fixture = createUnitTestContext();
    const paired = await new PairClientUseCase(fixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: fixture.context.config.pairingCode,
      scopes: ['devices:read']
    });

    await expect(
      invoke(
        createRequireClientToken(fixture.context, 'audit:read'),
        {
          headers: {
            'x-edge-client-token': paired.clientToken
          }
        } as unknown as FastifyRequest
      )
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      invoke(
        createRequireClientToken(fixture.context, 'devices:read'),
        {
          headers: {}
        } as unknown as FastifyRequest
      )
    ).rejects.toBeInstanceOf(DomainError);
  });
});
