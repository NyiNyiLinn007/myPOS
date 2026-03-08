export type ProductStatus = 'active' | 'archived';
export type StoreStatus = 'active' | 'inactive';
export type ReservationStatus = 'active' | 'released' | 'committed';
export type ActorType = 'user' | 'service' | 'system';
export type TokenType = 'user' | 'service';

export interface CatalogPrincipal {
  sub: string;
  tenantId: string;
  roles: string[];
  scopes: string[];
  tokenType: TokenType;
}

export interface StoreRecord {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  status: StoreStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaxRateRecord {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  rateBps: number;
  jurisdiction: string | null;
  inclusive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductRecord {
  id: string;
  tenantId: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  unitOfMeasure: string;
  status: ProductStatus;
  taxRateId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductPriceRecord {
  id: string;
  productId: string;
  storeId: string | null;
  currencyCode: string;
  amountMinor: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  createdAt: Date;
}

export interface InventoryAvailability {
  productId: string;
  storeId: string;
  onHandQty: number;
  reservedQty: number;
  availableQty: number;
}

export interface InventoryReservationRecord {
  id: string;
  tenantId: string;
  reservationKey: string;
  productId: string;
  storeId: string;
  quantity: number;
  status: ReservationStatus;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductSearchResult {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  unitOfMeasure: string;
  taxRateBps: number;
  currencyCode: string | null;
  amountMinor: number | null;
  onHandQty: number;
  reservedQty: number;
  availableQty: number;
}

export interface ProductDetail extends ProductSearchResult {
  description: string | null;
  taxRateId: string;
  taxRateCode: string;
  taxInclusive: boolean;
}

export interface OutboxEventInput {
  topic: string;
  eventKey: string;
  payload: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

export const normalizeCode = (value: string): string => value.trim().toUpperCase();
export const normalizeSku = (value: string): string => value.trim().toUpperCase();
export const normalizeBarcode = (value: string | undefined): string | null =>
  value ? value.trim() : null;
export const normalizeCurrencyCode = (value: string): string => value.trim().toUpperCase();
