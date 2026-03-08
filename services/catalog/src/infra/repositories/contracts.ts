import type { PoolClient } from 'pg';

import type {
  ActorType,
  InventoryAvailability,
  InventoryReservationRecord,
  OutboxEventInput,
  ProductDetail,
  ProductPriceRecord,
  ProductRecord,
  ProductSearchResult,
  StoreRecord,
  TaxRateRecord
} from '../../domain/models';

export interface CreateStoreInput {
  tenantId: string;
  code: string;
  name: string;
}

export interface CreateTaxRateInput {
  tenantId: string;
  code: string;
  name: string;
  rateBps: number;
  jurisdiction: string | null;
  inclusive: boolean;
}

export interface CreatePriceInput {
  storeId: string | null;
  currencyCode: string;
  amountMinor: number;
}

export interface CreateProductInput {
  tenantId: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  unitOfMeasure: string;
  taxRateId: string;
}

export interface SearchProductsInput {
  tenantId: string;
  storeId: string | null;
  currencyCode: string | null;
  q: string | null;
  barcode: string | null;
}

export interface InventoryPositionRecord {
  productId: string;
  storeId: string;
  onHandQty: number;
  reservedQty: number;
}

export interface StockMovementInput {
  tenantId: string;
  productId: string;
  storeId: string;
  movementType: 'initial_load' | 'adjustment' | 'reservation' | 'release' | 'commit';
  onHandDelta: number;
  reservedDelta: number;
  resultingOnHand: number;
  resultingReserved: number;
  reason: string;
  referenceType: string | null;
  referenceId: string | null;
  actorType: ActorType;
  actorId: string;
  metadata: Record<string, unknown>;
}

export interface CreateReservationInput {
  tenantId: string;
  reservationKey: string;
  productId: string;
  storeId: string;
  quantity: number;
  referenceType: string | null;
  referenceId: string | null;
}

export interface CatalogRepository {
  createStore(input: CreateStoreInput, client?: PoolClient): Promise<StoreRecord>;
  createTaxRate(input: CreateTaxRateInput, client?: PoolClient): Promise<TaxRateRecord>;
  findStoreById(tenantId: string, storeId: string, client?: PoolClient): Promise<StoreRecord | null>;
  findTaxRateById(
    tenantId: string,
    taxRateId: string,
    client?: PoolClient
  ): Promise<TaxRateRecord | null>;
  createProduct(input: CreateProductInput, client?: PoolClient): Promise<ProductRecord>;
  createPrices(
    productId: string,
    prices: CreatePriceInput[],
    client?: PoolClient
  ): Promise<ProductPriceRecord[]>;
  findProductById(tenantId: string, productId: string, client?: PoolClient): Promise<ProductRecord | null>;
  getProductDetail(
    tenantId: string,
    productId: string,
    storeId: string | null,
    currencyCode: string | null,
    client?: PoolClient
  ): Promise<ProductDetail | null>;
  searchProducts(
    input: SearchProductsInput,
    client?: PoolClient
  ): Promise<ProductSearchResult[]>;
}

export interface InventoryRepository {
  getAvailability(
    tenantId: string,
    productId: string,
    storeId: string,
    client?: PoolClient
  ): Promise<InventoryAvailability>;
  getAvailabilityForUpdate(
    tenantId: string,
    productId: string,
    storeId: string,
    client: PoolClient
  ): Promise<InventoryAvailability>;
  savePosition(position: InventoryPositionRecord, client: PoolClient): Promise<void>;
  appendMovement(input: StockMovementInput, client?: PoolClient): Promise<void>;
  createReservation(
    input: CreateReservationInput,
    client: PoolClient
  ): Promise<InventoryReservationRecord>;
  findReservationByKeyForUpdate(
    tenantId: string,
    reservationKey: string,
    client: PoolClient
  ): Promise<InventoryReservationRecord | null>;
  updateReservationStatus(
    reservationId: string,
    status: 'released' | 'committed',
    client: PoolClient
  ): Promise<void>;
}

export interface OutboxRepository {
  enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void>;
}
