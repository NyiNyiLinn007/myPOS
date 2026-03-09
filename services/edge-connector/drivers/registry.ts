import type {
  CashDrawerDriver,
  PrinterDriver,
  ScaleDriver,
  ScannerDriver,
  TerminalDriver
} from './contracts';
import { MockCashDrawerDriver } from './mock/mock-cash-drawer-driver';
import { MockPrinterDriver } from './mock/mock-printer-driver';
import { MockScaleDriver } from './mock/mock-scale-driver';
import { MockScannerDriver } from './mock/mock-scanner-driver';
import { MockTerminalDriver } from './mock/mock-terminal-driver';

export class DeviceRegistry {
  public constructor(
    public readonly printer: PrinterDriver,
    public readonly cashDrawer: CashDrawerDriver,
    public readonly scale: ScaleDriver,
    public readonly scanner: ScannerDriver,
    public readonly terminal: TerminalDriver
  ) {}

  public listDevices() {
    return [
      this.printer.descriptor,
      this.cashDrawer.descriptor,
      this.scale.descriptor,
      this.scanner.descriptor,
      this.terminal.descriptor
    ];
  }
}

export const createDeviceRegistry = (): DeviceRegistry =>
  new DeviceRegistry(
    new MockPrinterDriver(),
    new MockCashDrawerDriver(),
    new MockScaleDriver(),
    new MockScannerDriver(),
    new MockTerminalDriver()
  );
