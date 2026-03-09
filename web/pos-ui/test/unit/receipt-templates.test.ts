import { describe, expect, it } from 'vitest';

import {
  renderFullReceipt,
  renderReceipt,
  renderThermalReceipt
} from '../../src/print/receipt-templates';
import type { SaleReceipt } from '../../src/app/types';

const receipt: SaleReceipt = {
  clientSaleId: 'sale-1',
  createdAt: '2026-03-09T00:00:00.000Z',
  currencyCode: 'USD',
  id: 'receipt-1',
  lines: [
    {
      id: 'line-1',
      lineTotalMinor: 2625,
      name: 'Demo Item',
      quantity: 2,
      sku: 'SKU-1',
      taxMinor: 125,
      unitPriceMinor: 1250
    }
  ],
  note: 'Counter 2',
  orderId: 'order-1',
  orderNumber: 'ORD-1001',
  paymentId: 'payment-1',
  paymentStatus: 'captured',
  provider: 'psp-sim',
  providerPaymentId: 'provider-1',
  status: 'completed',
  storeId: 'store-1',
  storeName: 'Yangon Flagship',
  subtotalMinor: 2500,
  syncState: 'synced',
  taxMinor: 125,
  totalMinor: 2625
};

describe('receipt templates', () => {
  it('renders thermal receipt details', () => {
    const output = renderThermalReceipt(receipt);

    expect(output).toContain('ENTERPRISE POS');
    expect(output).toContain('ORD-1001');
    expect(output).toContain('Demo Item');
    expect(output).toContain('Thank you for keeping the line moving.');
  });

  it('renders full receipt details', () => {
    const output = renderFullReceipt(receipt);

    expect(output).toContain('Yangon Flagship');
    expect(output).toContain('Grand Total');
    expect(output).toContain('Payment: PSP-SIM / CAPTURED');
  });

  it('dispatches to the selected receipt template', () => {
    expect(renderReceipt(receipt, 'thermal')).toContain('ENTERPRISE POS');
    expect(renderReceipt(receipt, 'full')).toContain('Grand Total');
  });
});
