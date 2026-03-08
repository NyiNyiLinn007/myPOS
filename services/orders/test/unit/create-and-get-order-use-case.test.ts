import { describe, expect, it } from 'vitest';

import { CreateOrderUseCase } from '../../src/application/create-order-use-case';
import { GetOrderUseCase } from '../../src/application/get-order-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['cashier'],
  scopes: ['orders:write', 'orders:read'],
  sub: 'cashier-1',
  tenantId: 'tenant-1',
  tokenType: 'user' as const
};

describe('CreateOrderUseCase and GetOrderUseCase', () => {
  it('creates a draft order and loads it back', async () => {
    const { context, outbox } = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(context);
    const getOrder = new GetOrderUseCase(context);

    const created = await createOrder.execute({
      currencyCode: 'mmk',
      note: 'Counter sale',
      principal,
      storeId: 'store-1'
    });

    const fetched = await getOrder.execute({
      orderId: created.id,
      principal
    });

    expect(created.currencyCode).toBe('MMK');
    expect(fetched.status).toBe('draft');
    expect(outbox.items.at(-1)?.topic).toBe('orders.order.created');
  });

  it('rejects missing orders', async () => {
    const { context } = createUnitTestContext();
    const getOrder = new GetOrderUseCase(context);

    await expect(
      getOrder.execute({
        orderId: 'missing-order',
        principal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
