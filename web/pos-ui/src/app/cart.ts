import type { CartLine, CartSummary, CatalogItem } from './types';

export interface OrderLineInput {
  metadata: Record<string, unknown>;
  productId: string;
  productName: string;
  quantity: number;
  sku: string;
  taxRateBps: number;
  unitPriceMinor: number;
}

export interface CartLineAmounts {
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
}

export const calculateCartLineAmounts = (line: CartLine): CartLineAmounts => {
  const subtotalMinor = Math.round(line.quantity * line.unitPriceMinor);
  const taxMinor = Math.round((subtotalMinor * line.taxRateBps) / 10_000);

  return {
    subtotalMinor,
    taxMinor,
    totalMinor: subtotalMinor + taxMinor
  };
};

export const calculateCartSummary = (lines: CartLine[]): CartSummary =>
  lines.reduce<CartSummary>(
    (summary, line) => {
      const amounts = calculateCartLineAmounts(line);

      return {
        quantity: summary.quantity + line.quantity,
        subtotalMinor: summary.subtotalMinor + amounts.subtotalMinor,
        taxMinor: summary.taxMinor + amounts.taxMinor,
        totalMinor: summary.totalMinor + amounts.totalMinor
      };
    },
    {
      quantity: 0,
      subtotalMinor: 0,
      taxMinor: 0,
      totalMinor: 0
    }
  );

export const addCatalogItemToCart = (lines: CartLine[], item: CatalogItem): CartLine[] => {
  const existing = lines.find(
    (line) => line.productId === item.id && line.currencyCode === item.currencyCode
  );

  if (!existing) {
    return [
      ...lines,
      {
        barcode: item.barcode,
        currencyCode: item.currencyCode,
        lineId: crypto.randomUUID(),
        metadata: {
          source: item.source,
          storeId: item.storeId
        },
        name: item.name,
        productId: item.id,
        quantity: 1,
        sku: item.sku,
        taxRateBps: item.taxRateBps,
        unitPriceMinor: item.amountMinor
      }
    ];
  }

  return lines.map((line) =>
    line.lineId === existing.lineId
      ? {
          ...line,
          quantity: line.quantity + 1
        }
      : line
  );
};

export const updateCartLineQuantity = (
  lines: CartLine[],
  lineId: string,
  nextQuantity: number
): CartLine[] =>
  nextQuantity <= 0
    ? lines.filter((line) => line.lineId !== lineId)
    : lines.map((line) =>
        line.lineId === lineId
          ? {
              ...line,
              quantity: nextQuantity
            }
          : line
      );

export const removeCartLine = (lines: CartLine[], lineId: string): CartLine[] =>
  lines.filter((line) => line.lineId !== lineId);

export const buildOrderLines = (lines: CartLine[]): OrderLineInput[] =>
  lines.map((line) => ({
    metadata: line.metadata,
    productId: line.productId,
    productName: line.name,
    quantity: line.quantity,
    sku: line.sku,
    taxRateBps: line.taxRateBps,
    unitPriceMinor: line.unitPriceMinor
  }));

export const formatMoney = (amountMinor: number, currencyCode: string, locale = 'en-US'): string =>
  new Intl.NumberFormat(locale, {
    currency: currencyCode,
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
    style: 'currency'
  }).format(amountMinor / 100);
