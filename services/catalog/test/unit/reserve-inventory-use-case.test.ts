import { describe, expect, it } from 'vitest';

import { ReserveInventoryUseCase } from '../../src/application/reserve-inventory-use-case';
import { createUnitTestContext } from '../helpers/fakes';
import { DomainError } from '../../src/domain/errors';

const principal = {
  roles: ['service'],
  scopes: ['inventory:write'],
  sub: 'orders-service',
  tenantId: 'tenant-1',
  tokenType: 'service' as const
};

describe('ReserveInventoryUseCase', () => {
  it('creates a reservation and updates reserved quantity', async () => {
    const { catalog, context, inventory } = createUnitTestContext();
    const store = await catalog.createStore({ code: 'FRONT', name: 'Front', tenantId: principal.tenantId });
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const product = await catalog.createProduct({
      barcode: null,
      description: null,
      name: 'Milk Tea',
      sku: 'MILK-TEA',
      taxRateId: taxRate.id,
      tenantId: principal.tenantId,
      unitOfMeasure: 'cup'
    });
    await inventory.savePosition({
      onHandQty: 10,
      productId: product.id,
      reservedQty: 1,
      storeId: store.id
    });

    const useCase = new ReserveInventoryUseCase(context);
    const result = await useCase.execute({
      principal,
      productId: product.id,
      quantity: 3,
      reservationKey: 'order-1-line-1',
      storeId: store.id
    });

    expect(result.reservation.status).toBe('active');
    expect(result.availability.reservedQty).toBe(4);
  });

  it('is idempotent for the same active reservation key', async () => {
    const { catalog, context, inventory } = createUnitTestContext();
    const store = await catalog.createStore({ code: 'FRONT', name: 'Front', tenantId: principal.tenantId });
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const product = await catalog.createProduct({
      barcode: null,
      description: null,
      name: 'Milk Tea',
      sku: 'MILK-TEA',
      taxRateId: taxRate.id,
      tenantId: principal.tenantId,
      unitOfMeasure: 'cup'
    });
    await inventory.savePosition({
      onHandQty: 10,
      productId: product.id,
      reservedQty: 0,
      storeId: store.id
    });

    const useCase = new ReserveInventoryUseCase(context);
    await useCase.execute({
      principal,
      productId: product.id,
      quantity: 2,
      reservationKey: 'order-1-line-1',
      storeId: store.id
    });

    const second = await useCase.execute({
      principal,
      productId: product.id,
      quantity: 2,
      reservationKey: 'order-1-line-1',
      storeId: store.id
    });

    expect(second.reservation.quantity).toBe(2);
    expect(second.availability.reservedQty).toBe(2);
  });

  it('rejects reservations when availability is insufficient', async () => {
    const { catalog, context, inventory } = createUnitTestContext();
    const store = await catalog.createStore({ code: 'FRONT', name: 'Front', tenantId: principal.tenantId });
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const product = await catalog.createProduct({
      barcode: null,
      description: null,
      name: 'Milk Tea',
      sku: 'MILK-TEA',
      taxRateId: taxRate.id,
      tenantId: principal.tenantId,
      unitOfMeasure: 'cup'
    });
    await inventory.savePosition({
      onHandQty: 2,
      productId: product.id,
      reservedQty: 1,
      storeId: store.id
    });

    const useCase = new ReserveInventoryUseCase(context);

    await expect(
      useCase.execute({
        principal,
        productId: product.id,
        quantity: 2,
        reservationKey: 'order-1-line-1',
        storeId: store.id
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
