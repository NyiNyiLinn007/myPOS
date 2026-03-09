import { describe, expect, it } from 'vitest';

import { GetCommandAuditUseCase } from '../../app/application/get-command-audit-use-case';
import { PairClientUseCase } from '../../app/application/pair-client-use-case';
import { DomainError } from '../../app/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

describe('GetCommandAuditUseCase', () => {
  it('returns the client-scoped audit log', async () => {
    const fixture = createUnitTestContext();
    const paired = await new PairClientUseCase(fixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: fixture.context.config.pairingCode
    });

    const items = await new GetCommandAuditUseCase(fixture.context).execute({
      client: paired.client,
      limit: 10
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.commandName).toBe('client.paired');
  });

  it('rejects invalid limits', async () => {
    const fixture = createUnitTestContext();
    const paired = await new PairClientUseCase(fixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: fixture.context.config.pairingCode
    });

    await expect(
      new GetCommandAuditUseCase(fixture.context).execute({
        client: paired.client,
        limit: 0
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
