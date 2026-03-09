import { describe, expect, it, vi } from 'vitest';

import {
  addCatalogItemToCart,
  buildOrderLines,
  calculateCartLineAmounts,
  calculateCartSummary,
  removeCartLine,
  updateCartLineQuantity
} from '../../src/app/cart';
import type { CatalogItem } from '../../src/app/types';

const product: CatalogItem = {
  amountMinor: 1250,
  availableQty: 10,
  barcode: '8010001000012',
  currencyCode: 'USD',
  description: 'Demo item',
  id: 'product-1',
  name: 'Demo Item',
  sku: 'SKU-1',
  source: 'demo',
  storeId: 'store-1',
  taxInclusive: false,
  taxRateBps: 500,
  taxRateCode: 'STD5',
  unitOfMeasure: 'piece'
};

describe('cart helpers', () => {
  it('calculates line amounts with tax', () => {
    expect(
      calculateCartLineAmounts({
        barcode: product.barcode,
        currencyCode: product.currencyCode,
        lineId: '11111111-1111-1111-1111-111111111111',
        metadata: {},
        name: product.name,
        productId: product.id,
        quantity: 2,
        sku: product.sku,
        taxRateBps: product.taxRateBps,
        unitPriceMinor: product.amountMinor
      })
    ).toEqual({
      subtotalMinor: 2500,
      taxMinor: 125,
      totalMinor: 2625
    });
  });

  it('adds a new product to the cart', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-1111-1111-111111111111');

    expect(addCatalogItemToCart([], product)).toMatchObject([
      {
        lineId: '11111111-1111-1111-1111-111111111111',
        productId: 'product-1',
        quantity: 1
      }
    ]);
  });

  it('increments quantity when the same product is added twice', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-1111-1111-111111111111');
    const firstPass = addCatalogItemToCart([], product);

    expect(addCatalogItemToCart(firstPass, product)[0]?.quantity).toBe(2);
  });

  it('updates and removes cart lines by identifier', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-1111-1111-111111111111');
    const lines = addCatalogItemToCart([], product);

    const updated = updateCartLineQuantity(lines, '11111111-1111-1111-1111-111111111111', 3);

    expect(updated[0]?.quantity).toBe(3);
    expect(removeCartLine(updated, '11111111-1111-1111-1111-111111111111')).toEqual([]);
  });

  it('drops a line when quantity is set to zero', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-1111-1111-111111111111');
    const lines = addCatalogItemToCart([], product);

    expect(
      updateCartLineQuantity(lines, '11111111-1111-1111-1111-111111111111', 0)
    ).toEqual([]);
  });

  it('summarizes cart totals and order line payloads', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('11111111-1111-1111-1111-111111111111');
    const lines = updateCartLineQuantity(
      addCatalogItemToCart([], product),
      '11111111-1111-1111-1111-111111111111',
      2
    );

    expect(calculateCartSummary(lines)).toEqual({
      quantity: 2,
      subtotalMinor: 2500,
      taxMinor: 125,
      totalMinor: 2625
    });
    expect(buildOrderLines(lines)).toEqual([
      {
        metadata: {
          source: 'demo',
          storeId: 'store-1'
        },
        productId: 'product-1',
        productName: 'Demo Item',
        quantity: 2,
        sku: 'SKU-1',
        taxRateBps: 500,
        unitPriceMinor: 1250
      }
    ]);
  });
});
