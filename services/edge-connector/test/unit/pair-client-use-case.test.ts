import { describe, expect, it } from 'vitest';

import { PairClientUseCase } from '../../app/application/pair-client-use-case';
import { DomainError } from '../../app/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

describe('PairClientUseCase', () => {
  it('pairs a client, issues a token, and records an audit event', async () => {
    const fixture = createUnitTestContext();
    const result = await new PairClientUseCase(fixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: fixture.context.config.pairingCode
    });

    expect(result.client.clientName).toBe('cashier-browser');
    expect(result.clientToken).toContain('edge_client_');
    expect(fixture.commandAudit.items[0]?.commandName).toBe('client.paired');
  });

  it('rejects an invalid pairing code', async () => {
    const fixture = createUnitTestContext();

    await expect(
      new PairClientUseCase(fixture.context).execute({
        clientName: 'cashier-browser',
        pairingCode: 'wrong-code'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects client names shorter than three characters', async () => {
    const fixture = createUnitTestContext();

    await expect(
      new PairClientUseCase(fixture.context).execute({
        clientName: 'ab',
        pairingCode: fixture.context.config.pairingCode
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
