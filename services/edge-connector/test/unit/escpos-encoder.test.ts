import { describe, expect, it } from 'vitest';

import { encodeEscPosReceipt } from '../../drivers/escpos/encoder';

describe('encodeEscPosReceipt', () => {
  it('encodes text, separators, qr content, and a paper cut command', () => {
    const encoded = encodeEscPosReceipt({
      cutPaper: true,
      lines: [
        { type: 'text', value: 'Store Name', align: 'center', emphasized: true },
        { type: 'separator' },
        { type: 'qr', value: 'https://example.com/receipt/123' }
      ],
      openDrawer: false,
      printerId: 'printer-main',
      template: 'thermal'
    });

    expect(encoded.preview).toContain('Store Name');
    expect(encoded.preview).toContain('[QR] https://example.com/receipt/123');
    expect(encoded.buffer.includes(Buffer.from([0x1d, 0x56, 0x00]))).toBe(true);
  });
});
