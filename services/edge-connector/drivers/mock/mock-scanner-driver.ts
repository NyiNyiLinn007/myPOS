import { EventEmitter } from 'events';

import type { DeviceDescriptor } from '../../app/domain/models';
import type { ScannerDriver } from '../contracts';

export class MockScannerDriver extends EventEmitter implements ScannerDriver {
  public readonly descriptor: DeviceDescriptor = {
    capabilities: ['scanner.scan', 'scanner.simulateScan'],
    id: 'scanner-main',
    metadata: {
      driver: 'mock-scanner'
    },
    status: 'online',
    type: 'scanner'
  };

  public async simulateScan(event: { symbology: 'ean13' | 'code128' | 'qr' | 'manual'; value: string }) {
    const scanEvent = {
      deviceId: this.descriptor.id,
      scannedAt: new Date(),
      symbology: event.symbology,
      value: event.value
    };

    this.emit('scan', scanEvent);
    return scanEvent;
  }
}
