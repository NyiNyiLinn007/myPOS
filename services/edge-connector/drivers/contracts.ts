import type {
  CashDrawerKickResult,
  DeviceDescriptor,
  PrintReceiptResult,
  ReceiptPrintInput,
  ScaleReading,
  ScannerEvent,
  TerminalAuthorizationInput,
  TerminalAuthorizationResult,
  TerminalCaptureInput,
  TerminalCaptureResult
} from '../app/domain/models';

export interface PrinterDriver {
  readonly descriptor: DeviceDescriptor;
  printReceipt(input: ReceiptPrintInput): Promise<PrintReceiptResult>;
}

export interface CashDrawerDriver {
  readonly descriptor: DeviceDescriptor;
  kick(): Promise<CashDrawerKickResult>;
}

export interface ScaleDriver {
  readonly descriptor: DeviceDescriptor;
  readWeight(): Promise<ScaleReading>;
}

export interface TerminalDriver {
  readonly descriptor: DeviceDescriptor;
  authorize(input: TerminalAuthorizationInput): Promise<TerminalAuthorizationResult>;
  capture(input: TerminalCaptureInput): Promise<TerminalCaptureResult>;
}

export interface ScannerDriver {
  readonly descriptor: DeviceDescriptor;
  simulateScan(event: Pick<ScannerEvent, 'symbology' | 'value'>): Promise<ScannerEvent>;
  on(eventName: 'scan', listener: (event: ScannerEvent) => void): this;
  off(eventName: 'scan', listener: (event: ScannerEvent) => void): this;
}
