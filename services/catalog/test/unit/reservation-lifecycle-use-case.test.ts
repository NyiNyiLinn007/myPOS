import { describe, expect, it } from 'vitest';

import { CommitReservationUseCase } from '../../src/application/commit-reservation-use-case';
import { ReleaseReservationUseCase } from '../../src/application/release-reservation-use-case';
import { createUnitTestContext } from '../helpers/fakes';
import { DomainError } from '../../src/domain/errors';

const principal = {
  roles: ['service'],
  scopes: ['inventory:write'],
  sub: 'orders-service',
  tenantId: 'tenant-1',
  tokenType: 'service' as const
};

describe('Reservation lifecycle use cases', () => {
  it('releases an active reservation', async () => {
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
      reservedQty: 4,
      storeId: store.id
    });
    await inventory.createReservation({
      productId: product.id,
      quantity: 4,
      referenceId: null,
      referenceType: null,
      reservationKey: 'order-1-line-1',
      storeId: store.id,
      tenantId: principal.tenantId
    } as never);

    const useCase = new ReleaseReservationUseCase(context);
    const result = await useCase.execute({
      principal,
      reservationKey: 'order-1-line-1'
    });

    expect(result.reservation.status).toBe('released');
    expect(result.availability.reservedQty).toBe(0);
  });

  it('commits an active reservation to on-hand inventory', async () => {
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
      reservedQty: 3,
      storeId: store.id
    });
    await inventory.createReservation({
      productId: product.id,
      quantity: 3,
      referenceId: null,
      referenceType: null,
      reservationKey: 'order-1-line-1',
      storeId: store.id,
      tenantId: principal.tenantId
    } as never);

    const useCase = new CommitReservationUseCase(context);
    const result = await useCase.execute({
      principal,
      reservationKey: 'order-1-line-1'
    });

    expect(result.reservation.status).toBe('committed');
    expect(result.availability.onHandQty).toBe(7);
    expect(result.availability.reservedQty).toBe(0);
  });

  it('rejects committing released reservations', async () => {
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
    const reservation = await inventory.createReservation({
      productId: product.id,
      quantity: 1,
      referenceId: null,
      referenceType: null,
      reservationKey: 'order-1-line-1',
      storeId: store.id,
      tenantId: principal.tenantId
    } as never);
    reservation.status = 'released';

    const useCase = new CommitReservationUseCase(context);

    await expect(
      useCase.execute({
        principal,
        reservationKey: 'order-1-line-1'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('returns released reservations idempotently', async () => {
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
    const reservation = await inventory.createReservation({
      productId: product.id,
      quantity: 1,
      referenceId: null,
      referenceType: null,
      reservationKey: 'order-1-line-1',
      storeId: store.id,
      tenantId: principal.tenantId
    } as never);
    reservation.status = 'released';

    const useCase = new ReleaseReservationUseCase(context);
    const result = await useCase.execute({
      principal,
      reservationKey: 'order-1-line-1'
    });

    expect(result.reservation.status).toBe('released');
  });

  it('rejects missing reservations on release', async () => {
    const { context } = createUnitTestContext();
    const useCase = new ReleaseReservationUseCase(context);

    await expect(
      useCase.execute({
        principal,
        reservationKey: 'missing-reservation'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects missing reservations on commit', async () => {
    const { context } = createUnitTestContext();
    const useCase = new CommitReservationUseCase(context);

    await expect(
      useCase.execute({
        principal,
        reservationKey: 'missing-reservation'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('returns committed reservations idempotently', async () => {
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
    const reservation = await inventory.createReservation({
      productId: product.id,
      quantity: 1,
      referenceId: null,
      referenceType: null,
      reservationKey: 'order-1-line-1',
      storeId: store.id,
      tenantId: principal.tenantId
    } as never);
    reservation.status = 'committed';

    const useCase = new CommitReservationUseCase(context);
    const result = await useCase.execute({
      principal,
      reservationKey: 'order-1-line-1'
    });

    expect(result.reservation.status).toBe('committed');
  });

  it('rejects negative stock during commit when disabled', async () => {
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
      onHandQty: 0,
      productId: product.id,
      reservedQty: 1,
      storeId: store.id
    });
    await inventory.createReservation({
      productId: product.id,
      quantity: 1,
      referenceId: null,
      referenceType: null,
      reservationKey: 'order-1-line-1',
      storeId: store.id,
      tenantId: principal.tenantId
    } as never);

    const useCase = new CommitReservationUseCase(context);

    await expect(
      useCase.execute({
        principal,
        reservationKey: 'order-1-line-1'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects release of committed reservations', async () => {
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
    const reservation = await inventory.createReservation({
      productId: product.id,
      quantity: 1,
      referenceId: null,
      referenceType: null,
      reservationKey: 'order-1-line-1',
      storeId: store.id,
      tenantId: principal.tenantId
    } as never);
    reservation.status = 'committed';

    const useCase = new ReleaseReservationUseCase(context);

    await expect(
      useCase.execute({
        principal,
        reservationKey: 'order-1-line-1'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
