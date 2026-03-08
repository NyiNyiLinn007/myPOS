import { describe, expect, it } from 'vitest';

import { CreateOrderUseCase } from '../../src/application/create-order-use-case';
import { ReplaceOrderLinesUseCase } from '../../src/application/replace-order-lines-use-case';
import { SubmitOrderUseCase } from '../../src/application/submit-order-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['cashier'],
  scopes: ['orders:write', 'orders:read'],
  sub: 'cashier-1',
  tenantId: 'tenant-1',
  tokenType: 'user' as const
};

describe('ReplaceOrderLinesUseCase and SubmitOrderUseCase', () => {
  it('replaces draft order lines and submits the order', async () => {
    const { context, outbox } = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(context);
    const replaceOrderLines = new ReplaceOrderLinesUseCase(context);
    const submitOrder = new SubmitOrderUseCase(context);

    const order = await createOrder.execute({
      currencyCode: 'MMK',
      principal,
      storeId: 'store-1'
    });

    const updated = await replaceOrderLines.execute({
      lines: [
        {
          productId: 'product-1',
          productName: 'Milk Tea',
          quantity: 2,
          sku: 'milk-tea',
          taxRateBps: 700,
          unitPriceMinor: 2500
        }
      ],
      orderId: order.id,
      principal
    });

    const submitted = await submitOrder.execute({
      orderId: order.id,
      principal
    });

    expect(updated.totalMinor).toBe(5350);
    expect(submitted.status).toBe('awaiting_payment');
    expect(outbox.items.some((item) => item.topic === 'inventory.stock.reserve_requested')).toBe(true);
  });

  it('rejects empty replacement payloads', async () => {
    const { context } = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(context);
    const replaceOrderLines = new ReplaceOrderLinesUseCase(context);
    const order = await createOrder.execute({
      currencyCode: 'MMK',
      principal,
      storeId: 'store-1'
    });

    await expect(
      replaceOrderLines.execute({
        lines: [],
        orderId: order.id,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects submitting orders without lines', async () => {
    const { context } = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(context);
    const submitOrder = new SubmitOrderUseCase(context);
    const order = await createOrder.execute({
      currencyCode: 'MMK',
      principal,
      storeId: 'store-1'
    });

    await expect(
      submitOrder.execute({
        orderId: order.id,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects editing non-draft orders', async () => {
    const { context, orders } = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(context);
    const replaceOrderLines = new ReplaceOrderLinesUseCase(context);
    const order = await createOrder.execute({
      currencyCode: 'MMK',
      principal,
      storeId: 'store-1'
    });
    const stored = orders.orders.get(order.id)!;
    stored.status = 'awaiting_payment';

    await expect(
      replaceOrderLines.execute({
        lines: [
          {
            productId: 'product-1',
            productName: 'Milk Tea',
            quantity: 1,
            sku: 'milk-tea',
            taxRateBps: 700,
            unitPriceMinor: 2500
          }
        ],
        orderId: order.id,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
