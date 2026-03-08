import { describe, expect, it } from 'vitest';

import { AdjustInventoryUseCase } from '../../src/application/adjust-inventory-use-case';
import { createUnitTestContext } from '../helpers/fakes';
import { DomainError } from '../../src/domain/errors';

const principal = {
  roles: ['store_manager'],
  scopes: ['inventory:write'],
  sub: 'manager-1',
  tenantId: 'tenant-1',
  tokenType: 'user' as const
};

describe('AdjustInventoryUseCase', () => {
  it('adjusts on-hand inventory', async () => {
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
      onHandQty: 5,
      productId: product.id,
      reservedQty: 1,
      storeId: store.id
    });

    const useCase = new AdjustInventoryUseCase(context);
    const result = await useCase.execute({
      principal,
      productId: product.id,
      quantityDelta: 5,
      reason: 'restock',
      storeId: store.id
    });

    expect(result.onHandQty).toBe(10);
    expect(result.availableQty).toBe(9);
  });

  it('rejects negative stock when disabled', async () => {
    const { catalog, context } = createUnitTestContext();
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

    const useCase = new AdjustInventoryUseCase(context);

    await expect(
      useCase.execute({
        principal,
        productId: product.id,
        quantityDelta: -1,
        reason: 'shrink',
        storeId: store.id
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects missing products', async () => {
    const { catalog, context } = createUnitTestContext();
    const store = await catalog.createStore({ code: 'FRONT', name: 'Front', tenantId: principal.tenantId });
    const useCase = new AdjustInventoryUseCase(context);

    await expect(
      useCase.execute({
        principal,
        productId: 'missing-product',
        quantityDelta: 1,
        reason: 'restock',
        storeId: store.id
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
