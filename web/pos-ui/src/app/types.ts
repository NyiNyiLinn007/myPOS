export type ReceiptTemplate = 'thermal' | 'full';
export type PaymentProvider = 'psp-sim' | 'stripe';
export type SyncActionType = 'complete-sale' | 'refresh-catalog';

export interface PosStore {
  id: string;
  code: string;
  name: string;
  regionLabel: string;
  currencyCodes: string[];
}

export interface CatalogItem {
  id: string;
  sku: string;
  barcode: string | null;
  name: string;
  description: string | null;
  unitOfMeasure: string;
  taxRateBps: number;
  currencyCode: string;
  amountMinor: number;
  availableQty: number;
  taxRateCode: string;
  taxInclusive: boolean;
  storeId: string;
  source: 'demo' | 'remote';
}

export interface CartLine {
  lineId: string;
  productId: string;
  sku: string;
  barcode: string | null;
  name: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number;
  currencyCode: string;
  metadata: Record<string, unknown>;
}

export interface CartSummary {
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  quantity: number;
}

export interface SaleDraft {
  clientSaleId: string;
  currencyCode: string;
  note: string;
  paymentProvider: PaymentProvider;
  paymentToken: string;
  store: PosStore;
  lines: CartLine[];
}

export interface ReceiptLine {
  id: string;
  sku: string;
  name: string;
  quantity: number;
  unitPriceMinor: number;
  lineTotalMinor: number;
  taxMinor: number;
}

export interface SaleReceipt {
  id: string;
  clientSaleId: string;
  orderId: string | null;
  orderNumber: string;
  paymentId: string | null;
  providerPaymentId: string | null;
  provider: PaymentProvider;
  paymentStatus: string;
  status: 'queued' | 'completed' | 'failed';
  syncState: 'pending' | 'synced' | 'error';
  createdAt: string;
  currencyCode: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  storeId: string;
  storeName: string;
  note: string;
  lines: ReceiptLine[];
}

export interface RefreshCatalogPayload {
  q: string;
  barcode: string;
  currencyCode: string;
  storeId: string;
}

export interface CompleteSalePayload {
  receiptId: string;
  sale: SaleDraft;
}

export interface SyncAction<TPayload = CompleteSalePayload | RefreshCatalogPayload> {
  id: string;
  attempts: number;
  createdAt: string;
  lastError: string | null;
  payload: TPayload;
  type: SyncActionType;
}

export interface SyncResult {
  failed: SyncAction[];
  succeeded: SyncAction[];
}

export interface EdgeStatus {
  connected: boolean;
  lastError: string | null;
}
