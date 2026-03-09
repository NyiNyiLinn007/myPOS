import type {
  DeviceDescriptor,
  PrintReceiptResult,
  ReceiptPrintInput
} from '../../app/domain/models';
import type { PrinterDriver } from '../contracts';

import { encodeEscPosReceipt } from '../escpos/encoder';

export class MockPrinterDriver implements PrinterDriver {
  public readonly jobs: Array<{
    bytes: Buffer;
    preview: string;
    printedAt: Date;
  }> = [];

  public readonly descriptor: DeviceDescriptor = {
    capabilities: ['receipt.print', 'receipt.preview', 'escpos'],
    id: 'printer-main',
    metadata: {
      driver: 'mock-escpos',
      paperWidthMm: 80
    },
    status: 'online',
    type: 'printer'
  };

  public async printReceipt(input: ReceiptPrintInput): Promise<PrintReceiptResult> {
    const encoded = encodeEscPosReceipt(input);
    const printedAt = new Date();

    this.jobs.push({
      bytes: encoded.buffer,
      preview: encoded.preview,
      printedAt
    });

    return {
      bytesWritten: encoded.buffer.length,
      preview: encoded.preview,
      printerId: this.descriptor.id,
      printedAt
    };
  }
}
