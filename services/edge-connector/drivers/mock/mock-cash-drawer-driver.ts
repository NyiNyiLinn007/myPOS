import type { CashDrawerKickResult, DeviceDescriptor } from '../../app/domain/models';
import type { CashDrawerDriver } from '../contracts';

export class MockCashDrawerDriver implements CashDrawerDriver {
  public kickCount = 0;

  public readonly descriptor: DeviceDescriptor = {
    capabilities: ['cashDrawer.kick'],
    id: 'drawer-main',
    metadata: {
      driver: 'mock-drawer'
    },
    status: 'online',
    type: 'cash_drawer'
  };

  public async kick(): Promise<CashDrawerKickResult> {
    this.kickCount += 1;
    return {
      drawerId: this.descriptor.id,
      kickedAt: new Date()
    };
  }
}
