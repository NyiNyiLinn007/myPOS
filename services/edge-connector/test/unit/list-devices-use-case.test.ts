import { describe, expect, it } from 'vitest';

import { ListDevicesUseCase } from '../../app/application/list-devices-use-case';
import { PairClientUseCase } from '../../app/application/pair-client-use-case';

import { createUnitTestContext } from '../helpers/fakes';

describe('ListDevicesUseCase', () => {
  it('returns the configured mock devices', async () => {
    const fixture = createUnitTestContext();
    const paired = await new PairClientUseCase(fixture.context).execute({
      clientName: 'cashier-browser',
      pairingCode: fixture.context.config.pairingCode
    });

    const devices = await new ListDevicesUseCase(fixture.context).execute({
      client: paired.client
    });

    expect(devices.map((device) => device.type)).toEqual([
      'printer',
      'cash_drawer',
      'scale',
      'scanner',
      'terminal'
    ]);
  });
});
