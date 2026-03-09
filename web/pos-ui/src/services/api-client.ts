import type { CartLine, CatalogItem, PaymentProvider } from '../app/types';
import type { OrderLineInput } from '../app/cart';
import { buildAuthHeaders, type DevAuthConfig } from './auth-headers';

export interface OrderDetailResponse {
  currencyCode: string;
  id: string;
  note: string | null;
  orderNumber: string;
  status: string;
  storeId: string;
  subtotalMinor: number;
  taxTotalMinor: number;
  totalMinor: number;
}

export interface PaymentTokenResponse {
  id: string;
  provider: PaymentProvider;
  providerToken: string;
}

export interface PaymentDetailResponse {
  capturedMinor: number;
  id: string;
  orderId: string;
  provider: PaymentProvider;
  providerPaymentId: string;
  status: string;
}

export class ApiRequestError extends Error {
  public constructor(
    message: string,
    public readonly status: number | null,
    public readonly recoverable: boolean
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

interface SearchCatalogInput {
  barcode?: string;
  currencyCode: string;
  q?: string;
  storeId: string;
}

interface PosApiClientOptions {
  auth: DevAuthConfig;
  baseUrl: string;
  fetchImpl?: typeof fetch;
}

const buildQueryString = (params: Record<string, string | undefined>): string => {
  const query = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value) {
      query.set(key, value);
    }
  }

  const rendered = query.toString();
  return rendered.length > 0 ? `?${rendered}` : '';
};

export class PosApiClient {
  private readonly auth: DevAuthConfig;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  public constructor(options: PosApiClientOptions) {
    this.auth = options.auth;
    this.baseUrl = options.baseUrl.replace(/\/$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: HeadersInit = {
      ...buildAuthHeaders(this.auth),
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.headers ?? {})
    };

    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new ApiRequestError(detail || response.statusText, response.status, response.status >= 500);
      }

      if (response.status === 204) {
        return undefined as T;
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof ApiRequestError) {
        throw error;
      }

      throw new ApiRequestError(
        error instanceof Error ? error.message : 'Network request failed.',
        null,
        true
      );
    }
  }

  public async searchCatalog(input: SearchCatalogInput): Promise<CatalogItem[]> {
    const query = buildQueryString({
      barcode: input.barcode,
      currencyCode: input.currencyCode,
      q: input.q,
      storeId: input.storeId
    });

    const results = await this.request<Array<{
      amountMinor: number | null;
      availableQty: number;
      barcode: string | null;
      id: string;
      name: string;
      sku: string;
      taxRateBps: number;
      unitOfMeasure: string;
    }>>(`/api/v1/catalog/products/search${query}`);

    return results.map((item) => ({
      amountMinor: item.amountMinor ?? 0,
      availableQty: item.availableQty,
      barcode: item.barcode,
      currencyCode: input.currencyCode,
      description: null,
      id: item.id,
      name: item.name,
      sku: item.sku,
      source: 'remote',
      storeId: input.storeId,
      taxInclusive: false,
      taxRateBps: item.taxRateBps,
      taxRateCode: 'REMOTE',
      unitOfMeasure: item.unitOfMeasure
    }));
  }

  public createOrder(input: { currencyCode: string; note: string; storeId: string }): Promise<OrderDetailResponse> {
    return this.request<OrderDetailResponse>('/api/v1/orders', {
      body: JSON.stringify(input),
      method: 'POST'
    });
  }

  public replaceOrderLines(orderId: string, lines: OrderLineInput[]): Promise<OrderDetailResponse> {
    return this.request<OrderDetailResponse>(`/api/v1/orders/${orderId}/lines`, {
      body: JSON.stringify({ lines }),
      method: 'PUT'
    });
  }

  public submitOrder(orderId: string): Promise<OrderDetailResponse> {
    return this.request<OrderDetailResponse>(`/api/v1/orders/${orderId}/submit`, {
      method: 'POST'
    });
  }

  public registerPaymentToken(input: {
    provider: PaymentProvider;
    providerToken: string;
  }): Promise<PaymentTokenResponse> {
    return this.request<PaymentTokenResponse>('/api/v1/payment-tokens', {
      body: JSON.stringify(input),
      method: 'POST'
    });
  }

  public authorizePayment(input: {
    amountMinor: number;
    captureMode: 'manual' | 'automatic';
    currencyCode: string;
    idempotencyKey: string;
    orderId: string;
    paymentTokenId: string;
    provider: PaymentProvider;
    storeId: string;
  }): Promise<PaymentDetailResponse> {
    return this.request<PaymentDetailResponse>('/api/v1/payments/authorizations', {
      body: JSON.stringify(input),
      method: 'POST'
    });
  }

  public capturePayment(paymentId: string, input: {
    amountMinor: number;
    idempotencyKey: string;
  }): Promise<PaymentDetailResponse> {
    return this.request<PaymentDetailResponse>(`/api/v1/payments/${paymentId}/capture`, {
      body: JSON.stringify(input),
      method: 'POST'
    });
  }

  public recordOrderAuthorization(orderId: string, input: {
    amountMinor: number;
    idempotencyKey: string;
    provider: PaymentProvider;
    providerPaymentId: string;
  }): Promise<OrderDetailResponse> {
    return this.request<OrderDetailResponse>(`/api/v1/orders/${orderId}/payments/authorize`, {
      body: JSON.stringify(input),
      method: 'POST'
    });
  }

  public recordOrderCapture(orderId: string, input: {
    amountMinor: number;
    idempotencyKey: string;
    provider: PaymentProvider;
    providerPaymentId: string;
  }): Promise<OrderDetailResponse> {
    return this.request<OrderDetailResponse>(`/api/v1/orders/${orderId}/payments/capture`, {
      body: JSON.stringify(input),
      method: 'POST'
    });
  }

  public toCartPreview(lines: CartLine[]): OrderLineInput[] {
    return lines.map((line) => ({
      metadata: line.metadata,
      productId: line.productId,
      productName: line.name,
      quantity: line.quantity,
      sku: line.sku,
      taxRateBps: line.taxRateBps,
      unitPriceMinor: line.unitPriceMinor
    }));
  }
}
