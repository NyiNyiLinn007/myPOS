import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
import { CreateOrderUseCase } from '../../src/application/create-order-use-case';
import { ReplaceOrderLinesUseCase } from '../../src/application/replace-order-lines-use-case';
import { SubmitOrderUseCase } from '../../src/application/submit-order-use-case';
import { DomainError } from '../../src/domain/errors';
import { createUnitTestContext } from '../helpers/fakes';

const principal = {
  roles: ['service'],
  scopes: ['orders:write', 'payments:write'],
  sub: 'payments-service',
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
        quantity: 2,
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

describe('AuthorizePaymentUseCase', () => {
  it('authorizes a submitted order', async () => {
    const fixture = await createSubmittedOrder();
    const useCase = new AuthorizePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    const result = await useCase.execute({
      amountMinor: 5350,
      idempotencyKey: 'auth-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    expect(result.status).toBe('authorized');
    expect(result.payments).toHaveLength(1);
  });

  it('is idempotent for repeated authorization keys', async () => {
    const fixture = await createSubmittedOrder();
    const useCase = new AuthorizePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await useCase.execute({
      amountMinor: 5350,
      idempotencyKey: 'auth-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    const second = await useCase.execute({
      amountMinor: 5350,
      idempotencyKey: 'auth-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    expect(second.payments).toHaveLength(1);
  });

  it('rejects insufficient authorization amounts', async () => {
    const fixture = await createSubmittedOrder();
    const useCase = new AuthorizePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await expect(
      useCase.execute({
        amountMinor: 5000,
        idempotencyKey: 'auth-1',
        orderId,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects authorization for unknown orders', async () => {
    const fixture = createUnitTestContext();
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    await expect(
      useCase.execute({
        amountMinor: 5350,
        idempotencyKey: 'auth-missing',
        orderId: 'missing-order',
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-missing'
      })
    ).rejects.toMatchObject({
      code: 'not_found'
    });
  });

  it('rejects authorization unless the order is awaiting payment', async () => {
    const fixture = createUnitTestContext();
    const createOrder = new CreateOrderUseCase(fixture.context);
    const order = await createOrder.execute({
      currencyCode: 'MMK',
      principal,
      storeId: 'store-1'
    });
    const useCase = new AuthorizePaymentUseCase(fixture.context);

    await expect(
      useCase.execute({
        amountMinor: 5350,
        idempotencyKey: 'auth-draft',
        orderId: order.id,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-draft'
      })
    ).rejects.toMatchObject({
      code: 'order_not_authorizable'
    });
  });

  it('fails idempotent authorization lookups when the order no longer exists', async () => {
    const fixture = createUnitTestContext();
    const useCase = new AuthorizePaymentUseCase(fixture.context);
    fixture.orders.payments.set('missing-order', [
      {
        amountMinor: 5350,
        createdAt: new Date(),
        failureCode: null,
        failureMessage: null,
        id: 'attempt-1',
        idempotencyKey: 'auth-orphaned',
        metadata: {},
        orderId: 'missing-order',
        paymentType: 'authorization',
        provider: 'psp-sim',
        providerPaymentId: 'pay-1',
        status: 'authorized',
        updatedAt: new Date()
      }
    ]);

    await expect(
      useCase.execute({
        amountMinor: 5350,
        idempotencyKey: 'auth-orphaned',
        orderId: 'missing-order',
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      })
    ).rejects.toMatchObject({
      code: 'not_found'
    });
  });

  it('raises an error when the authorized order cannot be reloaded', async () => {
    const fixture = await createSubmittedOrder();
    const useCase = new AuthorizePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    fixture.orders.getOrderDetail = async () => null;

    await expect(
      useCase.execute({
        amountMinor: 5350,
        idempotencyKey: 'auth-reload',
        orderId,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-reload'
      })
    ).rejects.toThrow('Authorized order could not be loaded.');
  });
});
