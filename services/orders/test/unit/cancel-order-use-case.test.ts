import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
import { CancelOrderUseCase } from '../../src/application/cancel-order-use-case';
import { CreateOrderUseCase } from '../../src/application/create-order-use-case';
import { ReplaceOrderLinesUseCase } from '../../src/application/replace-order-lines-use-case';
import { SubmitOrderUseCase } from '../../src/application/submit-order-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['service'],
  scopes: ['orders:write', 'payments:write'],
  sub: 'orders-service',
  tenantId: 'tenant-1',
  tokenType: 'service' as const
};

const createSubmittedOrder = async () => {
  const fixture = createUnitTestContext();
  const createOrder = new CreateOrderUseCase(fixture.context);
  const replaceLines = new ReplaceOrderLinesUseCase(fixture.context);
  const submitOrder = new SubmitOrderUseCase(fixture.context);

  const order = await createOrder.execute({
    currencyCode: 'MMK',
    principal,
    storeId: 'store-1'
  });

  await replaceLines.execute({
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
  });

  await submitOrder.execute({
    orderId: order.id,
    principal
  });

  return fixture;
};

const createAuthorizedOrder = async () => {
  const fixture = await createSubmittedOrder();
  const authorizePayment = new AuthorizePaymentUseCase(fixture.context);
  const orderId = [...fixture.orders.orders.keys()][0]!;

  await authorizePayment.execute({
    amountMinor: 2675,
    idempotencyKey: 'auth-1',
    orderId,
    principal,
    provider: 'psp-sim',
    providerPaymentId: 'pay-1'
  });

  return fixture;
};

describe('CancelOrderUseCase', () => {
  it('cancels an authorized order and emits compensation events', async () => {
    const fixture = await createAuthorizedOrder();
    const useCase = new CancelOrderUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    const result = await useCase.execute({
      orderId,
      principal,
      reason: 'customer_left'
    });

    expect(result.status).toBe('cancelled');
    expect(fixture.outbox.items.some((item) => item.topic === 'inventory.stock.release_requested')).toBe(true);
    expect(fixture.outbox.items.some((item) => item.topic === 'payments.void.requested')).toBe(true);
  });

  it('returns cancelled orders idempotently', async () => {
    const fixture = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(fixture.context);
    const cancelOrder = new CancelOrderUseCase(fixture.context);
    const order = await createOrder.execute({
      currencyCode: 'MMK',
      principal,
      storeId: 'store-1'
    });

    await cancelOrder.execute({
      orderId: order.id,
      principal
    });

    const second = await cancelOrder.execute({
      orderId: order.id,
      principal
    });

    expect(second.status).toBe('cancelled');
  });

  it('cancels draft orders without emitting compensation events', async () => {
    const fixture = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(fixture.context);
    const cancelOrder = new CancelOrderUseCase(fixture.context);
    const order = await createOrder.execute({
      currencyCode: 'MMK',
      principal,
      storeId: 'store-1'
    });

    const result = await cancelOrder.execute({
      orderId: order.id,
      principal,
      reason: 'operator_cancelled'
    });

    expect(result.status).toBe('cancelled');
    expect(fixture.outbox.items.some((item) => item.topic === 'inventory.stock.release_requested')).toBe(false);
    expect(fixture.outbox.items.some((item) => item.topic === 'payments.void.requested')).toBe(false);
  });

  it('releases reserved stock when cancelling an awaiting-payment order', async () => {
    const fixture = await createSubmittedOrder();
    const cancelOrder = new CancelOrderUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    const result = await cancelOrder.execute({
      orderId,
      principal,
      reason: 'timeout'
    });

    expect(result.status).toBe('cancelled');
    expect(fixture.outbox.items.some((item) => item.topic === 'inventory.stock.release_requested')).toBe(true);
    expect(fixture.outbox.items.some((item) => item.topic === 'payments.void.requested')).toBe(false);
  });

  it('rejects cancelling completed orders', async () => {
    const fixture = await createAuthorizedOrder();
    const orderId = [...fixture.orders.orders.keys()][0]!;
    fixture.orders.orders.get(orderId)!.status = 'completed';
    const useCase = new CancelOrderUseCase(fixture.context);

    await expect(
      useCase.execute({
        orderId,
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects cancelling missing orders', async () => {
    const fixture = createUnitTestContext();
    const useCase = new CancelOrderUseCase(fixture.context);

    await expect(
      useCase.execute({
        orderId: 'missing-order',
        principal
      })
    ).rejects.toMatchObject({
      code: 'not_found'
    });
  });
});
