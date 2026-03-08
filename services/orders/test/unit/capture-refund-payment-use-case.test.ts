import { describe, expect, it } from 'vitest';

import { AuthorizePaymentUseCase } from '../../src/application/authorize-payment-use-case';
import { CapturePaymentUseCase } from '../../src/application/capture-payment-use-case';
import { CreateOrderUseCase } from '../../src/application/create-order-use-case';
import { RefundPaymentUseCase } from '../../src/application/refund-payment-use-case';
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

const createAuthorizedOrder = async () => {
  const fixture = await createSubmittedOrder();
  const authorizePayment = new AuthorizePaymentUseCase(fixture.context);
  const orderId = [...fixture.orders.orders.keys()][0]!;

  await authorizePayment.execute({
    amountMinor: 5350,
    idempotencyKey: 'auth-1',
    orderId,
    principal,
    provider: 'psp-sim',
    providerPaymentId: 'pay-1'
  });

  return fixture;
};

describe('CapturePaymentUseCase and RefundPaymentUseCase', () => {
  it('captures an authorized order and completes it', async () => {
    const fixture = await createAuthorizedOrder();
    const useCase = new CapturePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    const result = await useCase.execute({
      amountMinor: 5350,
      idempotencyKey: 'cap-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    expect(result.status).toBe('completed');
    expect(result.capturedMinor).toBe(5350);
  });

  it('rejects captures that exceed the order total', async () => {
    const fixture = await createAuthorizedOrder();
    const useCase = new CapturePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await expect(
      useCase.execute({
        amountMinor: 6000,
        idempotencyKey: 'cap-1',
        orderId,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('supports idempotent repeated captures', async () => {
    const fixture = await createAuthorizedOrder();
    const useCase = new CapturePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await useCase.execute({
      amountMinor: 5350,
      idempotencyKey: 'cap-idempotent',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    const second = await useCase.execute({
      amountMinor: 5350,
      idempotencyKey: 'cap-idempotent',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    expect(second.capturedMinor).toBe(5350);
    expect(second.payments.filter((payment) => payment.paymentType === 'capture')).toHaveLength(1);
  });

  it('supports partial captures without completing the order', async () => {
    const fixture = await createAuthorizedOrder();
    const useCase = new CapturePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    const result = await useCase.execute({
      amountMinor: 1000,
      idempotencyKey: 'cap-partial',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    expect(result.status).toBe('authorized');
    expect(result.capturedMinor).toBe(1000);
    expect(fixture.outbox.items.some((item) => item.topic === 'orders.order.completed')).toBe(false);
  });

  it('rejects captures unless the order is authorized or already partially captured', async () => {
    const fixture = await createSubmittedOrder();
    const useCase = new CapturePaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await expect(
      useCase.execute({
        amountMinor: 1000,
        idempotencyKey: 'cap-awaiting',
        orderId,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-awaiting'
      })
    ).rejects.toMatchObject({
      code: 'order_not_capturable'
    });
  });

  it('supports partial and full refunds', async () => {
    const fixture = await createAuthorizedOrder();
    const capturePayment = new CapturePaymentUseCase(fixture.context);
    const refundPayment = new RefundPaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await capturePayment.execute({
      amountMinor: 5350,
      idempotencyKey: 'cap-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    const partial = await refundPayment.execute({
      amountMinor: 1000,
      idempotencyKey: 'ref-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1',
      reason: 'customer_request'
    });

    const full = await refundPayment.execute({
      amountMinor: 4350,
      idempotencyKey: 'ref-2',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1',
      reason: 'customer_request'
    });

    expect(partial.status).toBe('completed');
    expect(full.status).toBe('refunded');
    expect(full.refundedMinor).toBe(5350);
  });

  it('rejects refunds beyond captured amounts', async () => {
    const fixture = await createAuthorizedOrder();
    const capturePayment = new CapturePaymentUseCase(fixture.context);
    const refundPayment = new RefundPaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await capturePayment.execute({
      amountMinor: 5350,
      idempotencyKey: 'cap-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    await expect(
      refundPayment.execute({
        amountMinor: 6000,
        idempotencyKey: 'ref-1',
        orderId,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects refunds when the order is not in a refundable state', async () => {
    const fixture = await createAuthorizedOrder();
    const refundPayment = new RefundPaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await expect(
      refundPayment.execute({
        amountMinor: 1000,
        idempotencyKey: 'ref-awaiting',
        orderId,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      })
    ).rejects.toMatchObject({
      code: 'order_not_refundable'
    });
  });

  it('rejects refunds when the order has no captured payments', async () => {
    const fixture = await createAuthorizedOrder();
    const refundPayment = new RefundPaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;
    fixture.orders.orders.get(orderId)!.status = 'completed';

    await expect(
      refundPayment.execute({
        amountMinor: 1000,
        idempotencyKey: 'ref-no-capture',
        orderId,
        principal,
        provider: 'psp-sim',
        providerPaymentId: 'pay-1'
      })
    ).rejects.toMatchObject({
      code: 'no_captured_payments'
    });
  });

  it('supports idempotent repeated refunds', async () => {
    const fixture = await createAuthorizedOrder();
    const capturePayment = new CapturePaymentUseCase(fixture.context);
    const refundPayment = new RefundPaymentUseCase(fixture.context);
    const orderId = [...fixture.orders.orders.keys()][0]!;

    await capturePayment.execute({
      amountMinor: 5350,
      idempotencyKey: 'cap-1',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    await refundPayment.execute({
      amountMinor: 1000,
      idempotencyKey: 'ref-idempotent',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    const second = await refundPayment.execute({
      amountMinor: 1000,
      idempotencyKey: 'ref-idempotent',
      orderId,
      principal,
      provider: 'psp-sim',
      providerPaymentId: 'pay-1'
    });

    expect(second.refundedMinor).toBe(1000);
    expect(second.payments.filter((payment) => payment.paymentType === 'refund')).toHaveLength(1);
  });
});
