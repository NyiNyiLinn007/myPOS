import { describe, expect, it } from 'vitest';

import { GetProductUseCase } from '../../src/application/get-product-use-case';
import { SearchProductsUseCase } from '../../src/application/search-products-use-case';
import { createUnitTestContext } from '../helpers/fakes';
import { DomainError } from '../../src/domain/errors';

const principal = {
  roles: ['cashier'],
  scopes: ['catalog:read', 'inventory:read'],
  sub: 'cashier-1',
  tenantId: 'tenant-1',
  tokenType: 'user' as const
};

describe('Search and Get Product Use Cases', () => {
  it('searches products by free text', async () => {
    const { catalog, context, inventory } = createUnitTestContext();
    const store = await catalog.createStore({
      code: 'FRONT',
      name: 'Front Register',
      tenantId: principal.tenantId
    });
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const product = await catalog.createProduct({
      barcode: '1234567890123',
      description: 'Chewy brown sugar milk tea',
      name: 'Brown Sugar Milk Tea',
      sku: 'BST-001',
      taxRateId: taxRate.id,
      tenantId: principal.tenantId,
      unitOfMeasure: 'cup'
    });
    await catalog.createPrices(product.id, [
      {
        amountMinor: 3500,
        currencyCode: 'MMK',
        storeId: store.id
      }
    ]);
    await inventory.savePosition({
      onHandQty: 20,
      productId: product.id,
      reservedQty: 2,
      storeId: store.id
    } as never);

    const useCase = new SearchProductsUseCase(context);
    const results = await useCase.execute({
      principal,
      q: 'milk tea',
      storeId: store.id
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.availableQty).toBe(18);
  });

  it('gets a product detail view', async () => {
    const { catalog, context } = createUnitTestContext();
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const product = await catalog.createProduct({
      barcode: '1234567890123',
      description: 'Chewy brown sugar milk tea',
      name: 'Brown Sugar Milk Tea',
      sku: 'BST-001',
      taxRateId: taxRate.id,
      tenantId: principal.tenantId,
      unitOfMeasure: 'cup'
    });

    const useCase = new GetProductUseCase(context);
    const detail = await useCase.execute({
      principal,
      productId: product.id
    });

    expect(detail.taxRateCode).toBe('VAT7');
  });

  it('rejects missing products', async () => {
    const { context } = createUnitTestContext();
    const useCase = new GetProductUseCase(context);

    await expect(
      useCase.execute({
        principal,
        productId: 'missing-product'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('searches products by barcode', async () => {
    const { catalog, context } = createUnitTestContext();
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    await catalog.createProduct({
      barcode: '1234567890123',
      description: null,
      name: 'Brown Sugar Milk Tea',
      sku: 'BST-001',
      taxRateId: taxRate.id,
      tenantId: principal.tenantId,
      unitOfMeasure: 'cup'
    });

    const useCase = new SearchProductsUseCase(context);
    const results = await useCase.execute({
      barcode: '1234567890123',
      principal
    });

    expect(results).toHaveLength(1);
  });

  it('returns all tenant products when no filters are provided', async () => {
    const { catalog, context } = createUnitTestContext();
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    await catalog.createProduct({
      barcode: null,
      description: null,
      name: 'Milk Tea',
      sku: 'MILK-TEA',
      taxRateId: taxRate.id,
      tenantId: principal.tenantId,
      unitOfMeasure: 'cup'
    });

    const useCase = new SearchProductsUseCase(context);
    const results = await useCase.execute({
      principal
    });

    expect(results).toHaveLength(1);
  });
});
