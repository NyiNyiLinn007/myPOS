import type { DeviceDescriptor } from '../../app/domain/models';
import type { ScaleDriver } from '../contracts';

export class MockScaleDriver implements ScaleDriver {
  public currentWeight = 1.25;

  public readonly descriptor: DeviceDescriptor = {
    capabilities: ['scale.readWeight'],
    id: 'scale-main',
    metadata: {
      driver: 'mock-scale',
      unit: 'kg'
    },
    status: 'online',
    type: 'scale'
  };

  public async readWeight() {
    return {
      measuredAt: new Date(),
      scaleId: this.descriptor.id,
      stable: true,
      unit: 'kg' as const,
      weight: this.currentWeight
    };
  }
}
