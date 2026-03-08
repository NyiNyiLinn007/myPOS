import { describe, expect, it } from 'vitest';

import { CreateProductUseCase } from '../../src/application/create-product-use-case';
import { createUnitTestContext } from '../helpers/fakes';
import { DomainError } from '../../src/domain/errors';

const principal = {
  roles: ['tenant_admin'],
  scopes: ['catalog:write', 'inventory:write'],
  sub: 'admin-1',
  tenantId: 'tenant-1',
  tokenType: 'user' as const
};

describe('CreateProductUseCase', () => {
  it('creates a product with pricing and initial stock', async () => {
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
    const useCase = new CreateProductUseCase(context);

    const result = await useCase.execute({
      barcode: '1234567890123',
      initialStock: {
        quantity: 10,
        storeId: store.id
      },
      name: 'Milk Tea',
      prices: [
        {
          amountMinor: 2500,
          currencyCode: 'mmk',
          storeId: store.id
        }
      ],
      principal,
      sku: 'milk-tea',
      taxRateId: taxRate.id,
      unitOfMeasure: 'cup'
    });

    expect(result.sku).toBe('MILK-TEA');
    expect(result.onHandQty).toBe(10);
    expect(inventory.movements.at(-1)?.movementType).toBe('initial_load');
  });

  it('rejects duplicate price combinations', async () => {
    const { catalog, context } = createUnitTestContext();
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const useCase = new CreateProductUseCase(context);

    await expect(
      useCase.execute({
        name: 'Milk Tea',
        prices: [
          { amountMinor: 2500, currencyCode: 'MMK' },
          { amountMinor: 2550, currencyCode: 'MMK' }
        ],
        principal,
        sku: 'milk-tea',
        taxRateId: taxRate.id,
        unitOfMeasure: 'cup'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects missing tax rates', async () => {
    const { context } = createUnitTestContext();
    const useCase = new CreateProductUseCase(context);

    await expect(
      useCase.execute({
        name: 'Milk Tea',
        prices: [{ amountMinor: 2500, currencyCode: 'MMK' }],
        principal,
        sku: 'milk-tea',
        taxRateId: 'missing-tax-rate',
        unitOfMeasure: 'cup'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects missing initial stock stores', async () => {
    const { catalog, context } = createUnitTestContext();
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const useCase = new CreateProductUseCase(context);

    await expect(
      useCase.execute({
        initialStock: {
          quantity: 5,
          storeId: 'missing-store'
        },
        name: 'Milk Tea',
        prices: [{ amountMinor: 2500, currencyCode: 'MMK' }],
        principal,
        sku: 'milk-tea',
        taxRateId: taxRate.id,
        unitOfMeasure: 'cup'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects empty price lists', async () => {
    const { catalog, context } = createUnitTestContext();
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const useCase = new CreateProductUseCase(context);

    await expect(
      useCase.execute({
        name: 'Milk Tea',
        prices: [],
        principal,
        sku: 'milk-tea',
        taxRateId: taxRate.id,
        unitOfMeasure: 'cup'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects duplicate skus', async () => {
    const { catalog, context } = createUnitTestContext();
    const taxRate = await catalog.createTaxRate({
      code: 'VAT7',
      inclusive: false,
      jurisdiction: 'MM',
      name: 'VAT 7%',
      rateBps: 700,
      tenantId: principal.tenantId
    });
    const useCase = new CreateProductUseCase(context);

    await useCase.execute({
      name: 'Milk Tea',
      prices: [{ amountMinor: 2500, currencyCode: 'MMK' }],
      principal,
      sku: 'milk-tea',
      taxRateId: taxRate.id,
      unitOfMeasure: 'cup'
    });

    await expect(
      useCase.execute({
        name: 'Milk Tea 2',
        prices: [{ amountMinor: 2600, currencyCode: 'MMK' }],
        principal,
        sku: 'milk-tea',
        taxRateId: taxRate.id,
        unitOfMeasure: 'cup'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
