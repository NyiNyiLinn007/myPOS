import { randomUUID } from 'crypto';

import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../src/application/context';
import {
  normalizeCode,
  normalizeCurrencyCode,
  normalizeSku,
  type InventoryAvailability,
  type InventoryReservationRecord,
  type ProductDetail,
  type ProductPriceRecord,
  type ProductRecord,
  type ProductSearchResult,
  type StoreRecord,
  type TaxRateRecord
} from '../../src/domain/models';
import { PgDatabase } from '../../src/infra/database';
import { CatalogMetrics } from '../../src/infra/metrics';
import { TokenVerifier } from '../../src/infra/token-verifier';
import type {
  CatalogRepository,
  CreatePriceInput,
  CreateProductInput,
  CreateReservationInput,
  CreateStoreInput,
  CreateTaxRateInput,
  InventoryPositionRecord,
  InventoryRepository,
  OutboxRepository,
  SearchProductsInput,
  StockMovementInput
} from '../../src/infra/repositories/contracts';
import { createTestConfig } from './base-config';

const positionKey = (productId: string, storeId: string): string => `${productId}:${storeId}`;

export class FakeDatabase {
  public async query(): Promise<never> {
    throw new Error('query() is not implemented in unit tests');
  }

  public async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return work({} as PoolClient);
  }

  public async close(): Promise<void> {
    return Promise.resolve();
  }
}

export class InMemoryCatalogRepository implements CatalogRepository {
  public readonly stores = new Map<string, StoreRecord>();
  public readonly taxRates = new Map<string, TaxRateRecord>();
  public readonly products = new Map<string, ProductRecord>();
  public readonly prices = new Map<string, ProductPriceRecord[]>();

  public async createStore(input: CreateStoreInput): Promise<StoreRecord> {
    if (
      [...this.stores.values()].some(
        (store) => store.tenantId === input.tenantId && store.code === input.code
      )
    ) {
      throw { code: '23505' };
    }

    const store: StoreRecord = {
      code: input.code,
      createdAt: new Date(),
      id: randomUUID(),
      name: input.name,
      status: 'active',
      tenantId: input.tenantId,
      updatedAt: new Date()
    };
    this.stores.set(store.id, store);
    return store;
  }

  public async createTaxRate(input: CreateTaxRateInput): Promise<TaxRateRecord> {
    if (
      [...this.taxRates.values()].some(
        (taxRate) => taxRate.tenantId === input.tenantId && taxRate.code === input.code
      )
    ) {
      throw { code: '23505' };
    }

    const taxRate: TaxRateRecord = {
      code: input.code,
      createdAt: new Date(),
      id: randomUUID(),
      inclusive: input.inclusive,
      jurisdiction: input.jurisdiction,
      name: input.name,
      rateBps: input.rateBps,
      tenantId: input.tenantId,
      updatedAt: new Date()
    };
    this.taxRates.set(taxRate.id, taxRate);
    return taxRate;
  }

  public async findStoreById(tenantId: string, storeId: string): Promise<StoreRecord | null> {
    const store = this.stores.get(storeId);
    return store && store.tenantId === tenantId ? store : null;
  }

  public async findTaxRateById(tenantId: string, taxRateId: string): Promise<TaxRateRecord | null> {
    const taxRate = this.taxRates.get(taxRateId);
    return taxRate && taxRate.tenantId === tenantId ? taxRate : null;
  }

  public async createProduct(input: CreateProductInput): Promise<ProductRecord> {
    if (
      [...this.products.values()].some(
        (product) =>
          product.tenantId === input.tenantId &&
          (product.sku === input.sku || (input.barcode && product.barcode === input.barcode))
      )
    ) {
      throw { code: '23505' };
    }

    const product: ProductRecord = {
      barcode: input.barcode,
      createdAt: new Date(),
      description: input.description,
      id: randomUUID(),
      name: input.name,
      sku: input.sku,
      status: 'active',
      taxRateId: input.taxRateId,
      tenantId: input.tenantId,
      unitOfMeasure: input.unitOfMeasure,
      updatedAt: new Date()
    };
    this.products.set(product.id, product);
    return product;
  }

  public async createPrices(productId: string, prices: CreatePriceInput[]): Promise<ProductPriceRecord[]> {
    const records: ProductPriceRecord[] = prices.map((price) => ({
      amountMinor: price.amountMinor,
      createdAt: new Date(),
      currencyCode: price.currencyCode,
      effectiveFrom: new Date(),
      effectiveTo: null,
      id: randomUUID(),
      productId,
      storeId: price.storeId
    }));
    this.prices.set(productId, records);
    return records;
  }

  public async findProductById(tenantId: string, productId: string): Promise<ProductRecord | null> {
    const product = this.products.get(productId);
    return product && product.tenantId === tenantId ? product : null;
  }

  public async getProductDetail(
    tenantId: string,
    productId: string,
    storeId: string | null,
    currencyCode: string | null
  ): Promise<ProductDetail | null> {
    const product = await this.findProductById(tenantId, productId);
    if (!product) {
      return null;
    }

    const taxRate = this.taxRates.get(product.taxRateId);
    if (!taxRate) {
      return null;
    }

    const priceCandidates = this.prices.get(productId) ?? [];
    const matchingPrice =
      priceCandidates.find(
        (price) =>
          price.storeId === storeId &&
          (!currencyCode || price.currencyCode === currencyCode)
      ) ??
      priceCandidates.find(
        (price) =>
          price.storeId === null &&
          (!currencyCode || price.currencyCode === currencyCode)
      ) ??
      null;

    const inventory = this.fakeAvailability(productId, storeId ?? '');

    return {
      amountMinor: matchingPrice?.amountMinor ?? null,
      availableQty: inventory.availableQty,
      barcode: product.barcode,
      currencyCode: matchingPrice?.currencyCode ?? null,
      description: product.description,
      id: product.id,
      name: product.name,
      onHandQty: inventory.onHandQty,
      reservedQty: inventory.reservedQty,
      sku: product.sku,
      taxInclusive: taxRate.inclusive,
      taxRateBps: taxRate.rateBps,
      taxRateCode: taxRate.code,
      taxRateId: taxRate.id,
      unitOfMeasure: product.unitOfMeasure
    };
  }

  public async searchProducts(input: SearchProductsInput): Promise<ProductSearchResult[]> {
    const normalizedCurrency = input.currencyCode ? normalizeCurrencyCode(input.currencyCode) : null;
    return [...this.products.values()]
      .filter((product) => product.tenantId === input.tenantId)
      .filter((product) =>
        input.barcode
          ? product.barcode === input.barcode
          : input.q
            ? product.name.toLowerCase().includes(input.q.toLowerCase()) ||
              product.sku === normalizeSku(input.q)
            : true
      )
      .map((product) => {
        const taxRate = this.taxRates.get(product.taxRateId)!;
        const priceCandidates = this.prices.get(product.id) ?? [];
        const matchingPrice =
          priceCandidates.find(
            (price) =>
              price.storeId === input.storeId &&
              (!normalizedCurrency || price.currencyCode === normalizedCurrency)
          ) ??
          priceCandidates.find(
            (price) =>
              price.storeId === null &&
              (!normalizedCurrency || price.currencyCode === normalizedCurrency)
          ) ??
          null;
        const inventory = this.fakeAvailability(product.id, input.storeId ?? '');

        return {
          amountMinor: matchingPrice?.amountMinor ?? null,
          availableQty: inventory.availableQty,
          barcode: product.barcode,
          currencyCode: matchingPrice?.currencyCode ?? null,
          id: product.id,
          name: product.name,
          onHandQty: inventory.onHandQty,
          reservedQty: inventory.reservedQty,
          sku: product.sku,
          taxRateBps: taxRate.rateBps,
          unitOfMeasure: product.unitOfMeasure
        };
      });
  }

  private fakeAvailability(productId: string, storeId: string): InventoryAvailability {
    const key = positionKey(productId, storeId);
    const position = inMemoryInventory.positions.get(key);
    const onHandQty = position?.onHandQty ?? 0;
    const reservedQty = position?.reservedQty ?? 0;

    return {
      availableQty: onHandQty - reservedQty,
      onHandQty,
      productId,
      reservedQty,
      storeId
    };
  }
}

export class InMemoryInventoryRepository implements InventoryRepository {
  public readonly positions = new Map<string, InventoryPositionRecord>();
  public readonly reservations = new Map<string, InventoryReservationRecord>();
  public readonly movements: StockMovementInput[] = [];

  public async getAvailability(
    _tenantId: string,
    productId: string,
    storeId: string
  ): Promise<InventoryAvailability> {
    const position = this.positions.get(positionKey(productId, storeId));
    const onHandQty = position?.onHandQty ?? 0;
    const reservedQty = position?.reservedQty ?? 0;

    return {
      availableQty: onHandQty - reservedQty,
      onHandQty,
      productId,
      reservedQty,
      storeId
    };
  }

  public async getAvailabilityForUpdate(
    tenantId: string,
    productId: string,
    storeId: string
  ): Promise<InventoryAvailability> {
    return this.getAvailability(tenantId, productId, storeId);
  }

  public async savePosition(position: InventoryPositionRecord): Promise<void> {
    this.positions.set(positionKey(position.productId, position.storeId), { ...position });
  }

  public async appendMovement(input: StockMovementInput): Promise<void> {
    this.movements.push(input);
  }

  public async createReservation(
    input: CreateReservationInput
  ): Promise<InventoryReservationRecord> {
    const reservation: InventoryReservationRecord = {
      createdAt: new Date(),
      id: randomUUID(),
      productId: input.productId,
      quantity: input.quantity,
      referenceId: input.referenceId,
      referenceType: input.referenceType,
      reservationKey: input.reservationKey,
      status: 'active',
      storeId: input.storeId,
      tenantId: input.tenantId,
      updatedAt: new Date()
    };
    this.reservations.set(reservation.reservationKey, reservation);
    return reservation;
  }

  public async findReservationByKeyForUpdate(
    tenantId: string,
    reservationKey: string
  ): Promise<InventoryReservationRecord | null> {
    const reservation = this.reservations.get(reservationKey);
    return reservation && reservation.tenantId === tenantId ? reservation : null;
  }

  public async updateReservationStatus(
    reservationId: string,
    status: 'released' | 'committed'
  ): Promise<void> {
    for (const reservation of this.reservations.values()) {
      if (reservation.id === reservationId) {
        reservation.status = status;
        reservation.updatedAt = new Date();
      }
    }
  }
}

export class InMemoryOutboxRepository implements OutboxRepository {
  public readonly items = new Array<{ topic: string; eventKey: string; payload: Record<string, unknown> }>();

  public async enqueue(input: { topic: string; eventKey: string; payload: Record<string, unknown> }): Promise<void> {
    this.items.push(input);
  }
}

export interface CatalogUnitTestContext {
  context: ApplicationContext;
  catalog: InMemoryCatalogRepository;
  inventory: InMemoryInventoryRepository;
  outbox: InMemoryOutboxRepository;
}

const inMemoryInventory = new InMemoryInventoryRepository();

export const createUnitTestContext = (): CatalogUnitTestContext => {
  inMemoryInventory.positions.clear();
  inMemoryInventory.reservations.clear();
  inMemoryInventory.movements.length = 0;

  const config = createTestConfig();
  const catalog = new InMemoryCatalogRepository();
  const outbox = new InMemoryOutboxRepository();

  const context: ApplicationContext = {
    config,
    database: new FakeDatabase() as unknown as PgDatabase,
    metrics: new CatalogMetrics(),
    repositories: {
      catalog,
      inventory: inMemoryInventory,
      outbox
    },
    tokenVerifier: new TokenVerifier(config)
  };

  return {
    catalog,
    context,
    inventory: inMemoryInventory,
    outbox
  };
};
