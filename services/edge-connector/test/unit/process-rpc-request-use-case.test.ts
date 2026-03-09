import { describe, expect, it } from 'vitest';

import { CreateSessionUseCase } from '../../app/application/create-session-use-case';
import { PairClientUseCase } from '../../app/application/pair-client-use-case';
import { ProcessRpcRequestUseCase } from '../../app/application/process-rpc-request-use-case';
import { DomainError } from '../../app/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

const pairAndCreateSession = async () => {
  const fixture = createUnitTestContext();
  const pairing = await new PairClientUseCase(fixture.context).execute({
    clientName: 'cashier-browser',
    pairingCode: fixture.context.config.pairingCode
  });
  const session = await new CreateSessionUseCase(fixture.context).execute({
    clientToken: pairing.clientToken
  });

  return {
    fixture,
    pairing,
    session
  };
};

describe('ProcessRpcRequestUseCase', () => {
  it('lists devices over rpc', async () => {
    const { fixture, session } = await pairAndCreateSession();

    const result = await new ProcessRpcRequestUseCase(fixture.context).execute({
      request: {
        id: '1',
        jsonrpc: '2.0',
        method: 'device.list',
        params: {}
      },
      sessionToken: session.sessionToken
    });

    expect((result.result.items as unknown[])).toHaveLength(5);
  });

  it('prints receipts and records command audit entries', async () => {
    const { fixture, session } = await pairAndCreateSession();

    const result = await new ProcessRpcRequestUseCase(fixture.context).execute({
      request: {
        id: '2',
        jsonrpc: '2.0',
        method: 'receipt.print',
        params: {
          lines: [
            {
              type: 'text',
              value: 'Total 12.00'
            }
          ],
          openDrawer: true,
          template: 'thermal'
        }
      },
      sessionToken: session.sessionToken
    });

    expect(result.result.printerId).toBe('printer-main');
    expect(fixture.commandAudit.items.at(-1)?.commandName).toBe('receipt.print');
  });

  it('handles drawer, scale, terminal, and scanner commands', async () => {
    const { fixture, session } = await pairAndCreateSession();
    const useCase = new ProcessRpcRequestUseCase(fixture.context);

    const drawer = await useCase.execute({
      request: {
        id: 'drawer',
        jsonrpc: '2.0',
        method: 'cashDrawer.kick',
        params: {}
      },
      sessionToken: session.sessionToken
    });
    const scale = await useCase.execute({
      request: {
        id: 'scale',
        jsonrpc: '2.0',
        method: 'scale.readWeight',
        params: {}
      },
      sessionToken: session.sessionToken
    });
    const authorized = await useCase.execute({
      request: {
        id: 'auth',
        jsonrpc: '2.0',
        method: 'terminal.authorize',
        params: {
          amountMinor: 1_250,
          captureMode: 'manual',
          currencyCode: 'usd',
          orderId: 'order-1'
        }
      },
      sessionToken: session.sessionToken
    });
    const captured = await useCase.execute({
      request: {
        id: 'capture',
        jsonrpc: '2.0',
        method: 'terminal.capture',
        params: {
          amountMinor: 1_250,
          providerReference: authorized.result.providerReference
        }
      },
      sessionToken: session.sessionToken
    });
    const scan = await useCase.execute({
      request: {
        id: 'scan',
        jsonrpc: '2.0',
        method: 'scanner.simulateScan',
        params: {
          symbology: 'manual',
          value: '12345'
        }
      },
      sessionToken: session.sessionToken
    });

    expect(drawer.result.drawerId).toBe('drawer-main');
    expect(scale.result.scaleId).toBe('scale-main');
    expect(authorized.result.status).toBe('authorized');
    expect(captured.result.status).toBe('captured');
    expect(scan.result.value).toBe('12345');
  });

  it('rejects invalid params, under-scoped calls, invalid sessions, and unknown methods', async () => {
    const { fixture, session } = await pairAndCreateSession();
    const useCase = new ProcessRpcRequestUseCase(fixture.context);

    await expect(
      useCase.execute({
        request: {
          id: '3',
          jsonrpc: '2.0',
          method: 'device.unknown',
          params: {}
        },
        sessionToken: session.sessionToken
      })
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      useCase.execute({
        request: {
          id: '5',
          jsonrpc: '2.0',
          method: 'receipt.print',
          params: {
            lines: []
          }
        },
        sessionToken: session.sessionToken
      })
    ).rejects.toBeInstanceOf(DomainError);

    const limitedFixture = createUnitTestContext();
    const limitedPairing = await new PairClientUseCase(limitedFixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: limitedFixture.context.config.pairingCode,
      scopes: ['devices:read']
    });
    const limitedSession = await new CreateSessionUseCase(limitedFixture.context).execute({
      clientToken: limitedPairing.clientToken
    });

    await expect(
      new ProcessRpcRequestUseCase(limitedFixture.context).execute({
        request: {
          id: '6',
          jsonrpc: '2.0',
          method: 'terminal.authorize',
          params: {
            amountMinor: 1_000,
            currencyCode: 'USD',
            orderId: 'order-1'
          }
        },
        sessionToken: limitedSession.sessionToken
      })
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      useCase.execute({
        request: {
          id: '4',
          jsonrpc: '2.0',
          method: 'device.list',
          params: {}
        },
        sessionToken: 'edge_session_invalid'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
