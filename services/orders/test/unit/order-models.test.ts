import { describe, expect, it } from 'vitest';

import { calculateOrderTotals, capturedAmount, refundedAmount } from '../../src/domain/models';

describe('order domain helpers', () => {
  it('calculates line and order totals', () => {
    const totals = calculateOrderTotals([
      {
        productId: 'product-1',
        productName: 'Milk Tea',
        quantity: 2,
        sku: 'milk-tea',
        taxRateBps: 700,
        unitPriceMinor: 2500
      },
      {
        productId: 'product-2',
        productName: 'Pearl Add-on',
        quantity: 1,
        sku: 'pearl',
        taxRateBps: 700,
        unitPriceMinor: 500
      }
    ]);

    expect(totals.subtotalMinor).toBe(5500);
    expect(totals.taxTotalMinor).toBe(385);
    expect(totals.totalMinor).toBe(5885);
    expect(totals.lines[0]?.sku).toBe('MILK-TEA');
  });

  it('sums captured and refunded payment amounts', () => {
    const payments = [
      {
        amountMinor: 1000,
        paymentType: 'authorization',
        status: 'authorized'
      },
      {
        amountMinor: 1000,
        paymentType: 'capture',
        status: 'captured'
      },
      {
        amountMinor: 250,
        paymentType: 'refund',
        status: 'refunded'
      }
    ] as const;

    expect(capturedAmount(payments as never)).toBe(1000);
    expect(refundedAmount(payments as never)).toBe(250);
  });
});
