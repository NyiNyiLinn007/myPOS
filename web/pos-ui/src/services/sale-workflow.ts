import {
  buildOrderLines,
  calculateCartLineAmounts,
  calculateCartSummary
} from '../app/cart';
import type { PaymentProvider, ReceiptLine, SaleDraft, SaleReceipt } from '../app/types';

export interface SaleWorkflowGateway {
  authorizePayment(input: {
    amountMinor: number;
    captureMode: 'manual' | 'automatic';
    currencyCode: string;
    idempotencyKey: string;
    orderId: string;
    paymentTokenId: string;
    provider: PaymentProvider;
    storeId: string;
  }): Promise<{ id: string; providerPaymentId: string; status: string }>;
  capturePayment(paymentId: string, input: {
    amountMinor: number;
    idempotencyKey: string;
  }): Promise<{ id: string; providerPaymentId: string; status: string }>;
  createOrder(input: {
    currencyCode: string;
    note: string;
    storeId: string;
  }): Promise<{ id: string; orderNumber: string }>;
  recordOrderAuthorization(orderId: string, input: {
    amountMinor: number;
    idempotencyKey: string;
    provider: PaymentProvider;
    providerPaymentId: string;
  }): Promise<{ id: string; orderNumber: string }>;
  recordOrderCapture(orderId: string, input: {
    amountMinor: number;
    idempotencyKey: string;
    provider: PaymentProvider;
    providerPaymentId: string;
  }): Promise<{ id: string; orderNumber: string }>;
  registerPaymentToken(input: {
    provider: PaymentProvider;
    providerToken: string;
  }): Promise<{ id: string }>;
  replaceOrderLines(orderId: string, lines: ReturnType<typeof buildOrderLines>): Promise<unknown>;
  submitOrder(orderId: string): Promise<unknown>;
}

const toReceiptLines = (draft: SaleDraft): ReceiptLine[] =>
  draft.lines.map((line) => {
    const amounts = calculateCartLineAmounts(line);
    return {
      id: line.lineId,
      lineTotalMinor: amounts.totalMinor,
      name: line.name,
      quantity: line.quantity,
      sku: line.sku,
      taxMinor: amounts.taxMinor,
      unitPriceMinor: line.unitPriceMinor
    };
  });

export const buildQueuedReceipt = (draft: SaleDraft): SaleReceipt => {
  const summary = calculateCartSummary(draft.lines);

  return {
    clientSaleId: draft.clientSaleId,
    createdAt: new Date().toISOString(),
    currencyCode: draft.currencyCode,
    id: crypto.randomUUID(),
    lines: toReceiptLines(draft),
    note: draft.note,
    orderId: null,
    orderNumber: `QUEUED-${draft.clientSaleId.slice(0, 8).toUpperCase()}`,
    paymentId: null,
    paymentStatus: 'queued',
    provider: draft.paymentProvider,
    providerPaymentId: null,
    status: 'queued',
    storeId: draft.store.id,
    storeName: draft.store.name,
    subtotalMinor: summary.subtotalMinor,
    syncState: 'pending',
    taxMinor: summary.taxMinor,
    totalMinor: summary.totalMinor
  };
};

export class SaleWorkflowService {
  public constructor(private readonly gateway: SaleWorkflowGateway) {}

  public async completeSale(draft: SaleDraft): Promise<SaleReceipt> {
    if (draft.lines.length === 0) {
      throw new Error('A sale requires at least one cart line.');
    }

    const summary = calculateCartSummary(draft.lines);
    const order = await this.gateway.createOrder({
      currencyCode: draft.currencyCode,
      note: draft.note,
      storeId: draft.store.id
    });

    await this.gateway.replaceOrderLines(order.id, buildOrderLines(draft.lines));
    await this.gateway.submitOrder(order.id);

    const token = await this.gateway.registerPaymentToken({
      provider: draft.paymentProvider,
      providerToken: draft.paymentToken
    });

    const authorization = await this.gateway.authorizePayment({
      amountMinor: summary.totalMinor,
      captureMode: 'manual',
      currencyCode: draft.currencyCode,
      idempotencyKey: `${draft.clientSaleId}-authorize`,
      orderId: order.id,
      paymentTokenId: token.id,
      provider: draft.paymentProvider,
      storeId: draft.store.id
    });

    await this.gateway.recordOrderAuthorization(order.id, {
      amountMinor: summary.totalMinor,
      idempotencyKey: `${draft.clientSaleId}-order-authorize`,
      provider: draft.paymentProvider,
      providerPaymentId: authorization.providerPaymentId
    });

    const capture = await this.gateway.capturePayment(authorization.id, {
      amountMinor: summary.totalMinor,
      idempotencyKey: `${draft.clientSaleId}-capture`
    });

    const completedOrder = await this.gateway.recordOrderCapture(order.id, {
      amountMinor: summary.totalMinor,
      idempotencyKey: `${draft.clientSaleId}-order-capture`,
      provider: draft.paymentProvider,
      providerPaymentId: capture.providerPaymentId
    });

    return {
      clientSaleId: draft.clientSaleId,
      createdAt: new Date().toISOString(),
      currencyCode: draft.currencyCode,
      id: crypto.randomUUID(),
      lines: toReceiptLines(draft),
      note: draft.note,
      orderId: completedOrder.id,
      orderNumber: completedOrder.orderNumber,
      paymentId: capture.id,
      paymentStatus: capture.status,
      provider: draft.paymentProvider,
      providerPaymentId: capture.providerPaymentId,
      status: 'completed',
      storeId: draft.store.id,
      storeName: draft.store.name,
      subtotalMinor: summary.subtotalMinor,
      syncState: 'synced',
      taxMinor: summary.taxMinor,
      totalMinor: summary.totalMinor
    };
  }
}
