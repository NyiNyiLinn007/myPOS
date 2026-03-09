import type { ReceiptLine, ReceiptPrintInput } from '../../app/domain/models';

const ESC = 0x1b;
const GS = 0x1d;

const alignmentCode = (align: 'left' | 'center' | 'right' | undefined): number => {
  switch (align) {
    case 'center':
      return 1;
    case 'right':
      return 2;
    default:
      return 0;
  }
};

const renderLinePreview = (line: ReceiptLine): string => {
  switch (line.type) {
    case 'separator':
      return line.value ?? '--------------------------------';
    case 'qr':
      return `[QR] ${line.value}`;
    case 'text':
      return line.value;
  }
};

export const encodeEscPosReceipt = (
  input: ReceiptPrintInput
): { buffer: Buffer; preview: string } => {
  const chunks: number[] = [ESC, 0x40];
  const previewLines: string[] = [];

  for (const line of input.lines) {
    if (line.type === 'text') {
      chunks.push(ESC, 0x61, alignmentCode(line.align));
      chunks.push(ESC, 0x45, line.emphasized ? 1 : 0);
      chunks.push(...Buffer.from(line.value, 'utf8'));
      chunks.push(0x0a);
      previewLines.push(renderLinePreview(line));
      continue;
    }

    if (line.type === 'separator') {
      chunks.push(...Buffer.from(renderLinePreview(line), 'utf8'));
      chunks.push(0x0a);
      previewLines.push(renderLinePreview(line));
      continue;
    }

    chunks.push(...Buffer.from(`[QR] ${line.value}`, 'utf8'));
    chunks.push(0x0a);
    previewLines.push(renderLinePreview(line));
  }

  chunks.push(0x0a, 0x0a);

  if (input.openDrawer) {
    chunks.push(ESC, 0x70, 0x00, 0x19, 0xfa);
  }

  if (input.cutPaper ?? true) {
    chunks.push(GS, 0x56, 0x00);
  }

  return {
    buffer: Buffer.from(chunks),
    preview: previewLines.join('\n')
  };
};
