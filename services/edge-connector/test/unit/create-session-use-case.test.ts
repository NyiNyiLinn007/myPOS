import { describe, expect, it } from 'vitest';

import { CreateSessionUseCase } from '../../app/application/create-session-use-case';
import { PairClientUseCase } from '../../app/application/pair-client-use-case';
import { DomainError } from '../../app/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

describe('CreateSessionUseCase', () => {
  it('creates a short-lived session for a paired client', async () => {
    const fixture = createUnitTestContext();
    const pairing = await new PairClientUseCase(fixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: fixture.context.config.pairingCode
    });

    const result = await new CreateSessionUseCase(fixture.context).execute({
      clientToken: pairing.clientToken
    });

    expect(result.sessionToken).toContain('edge_session_');
    expect(result.websocketUrl).toContain('/rpc/v1?sessionToken=');
    expect(fixture.commandAudit.items.at(-1)?.commandName).toBe('session.created');
  });

  it('rejects unknown client tokens', async () => {
    const fixture = createUnitTestContext();

    await expect(
      new CreateSessionUseCase(fixture.context).execute({
        clientToken: 'edge_client_invalid'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
