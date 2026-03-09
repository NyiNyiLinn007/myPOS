import { calculateCartLineAmounts, formatMoney } from '../app/cart';
import type { ReceiptTemplate, SaleReceipt } from '../app/types';

const thermalDivider = '----------------------------------------';

const renderLine = (receipt: SaleReceipt): string[] =>
  receipt.lines.map((line) => {
    const amount = formatMoney(line.lineTotalMinor, receipt.currencyCode);
    return `${line.quantity} x ${line.name} (${line.sku})`.padEnd(30, ' ') + amount.padStart(10, ' ');
  });

export const renderThermalReceipt = (receipt: SaleReceipt): string =>
  [
    'ENTERPRISE POS',
    receipt.storeName.toUpperCase(),
    thermalDivider,
    `Order: ${receipt.orderNumber}`,
    `Status: ${receipt.status.toUpperCase()} / ${receipt.paymentStatus.toUpperCase()}`,
    `Printed: ${new Date(receipt.createdAt).toLocaleString()}`,
    thermalDivider,
    ...renderLine(receipt),
    thermalDivider,
    `Subtotal ${formatMoney(receipt.subtotalMinor, receipt.currencyCode)}`,
    `Tax      ${formatMoney(receipt.taxMinor, receipt.currencyCode)}`,
    `TOTAL    ${formatMoney(receipt.totalMinor, receipt.currencyCode)}`,
    thermalDivider,
    receipt.note || 'No note',
    'Thank you for keeping the line moving.'
  ].join('\n');

export const renderFullReceipt = (receipt: SaleReceipt): string =>
  [
    `${receipt.storeName}  |  Enterprise POS`,
    `${receipt.orderNumber}  |  ${new Date(receipt.createdAt).toLocaleString()}`,
    '',
    ...receipt.lines.map((line) => {
      const amounts = calculateCartLineAmounts({
        barcode: null,
        currencyCode: receipt.currencyCode,
        lineId: line.id,
        metadata: {},
        name: line.name,
        productId: line.id,
        quantity: line.quantity,
        sku: line.sku,
        taxRateBps: Math.round((line.taxMinor / Math.max(line.lineTotalMinor - line.taxMinor, 1)) * 10_000),
        unitPriceMinor: line.unitPriceMinor
      });

      return `${line.name}\nSKU ${line.sku} | Qty ${line.quantity} | Unit ${formatMoney(line.unitPriceMinor, receipt.currencyCode)} | Tax ${formatMoney(amounts.taxMinor, receipt.currencyCode)}`;
    }),
    '',
    `Subtotal: ${formatMoney(receipt.subtotalMinor, receipt.currencyCode)}`,
    `Tax: ${formatMoney(receipt.taxMinor, receipt.currencyCode)}`,
    `Grand Total: ${formatMoney(receipt.totalMinor, receipt.currencyCode)}`,
    `Payment: ${receipt.provider.toUpperCase()} / ${receipt.paymentStatus.toUpperCase()}`,
    `Sync: ${receipt.syncState.toUpperCase()}`
  ].join('\n');

export const renderReceipt = (receipt: SaleReceipt, template: ReceiptTemplate): string =>
  template === 'thermal' ? renderThermalReceipt(receipt) : renderFullReceipt(receipt);
