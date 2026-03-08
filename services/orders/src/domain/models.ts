export type OrderStatus =
  | 'draft'
  | 'awaiting_payment'
  | 'authorized'
  | 'completed'
  | 'cancelled'
  | 'refunded';

export type PaymentType = 'authorization' | 'capture' | 'refund' | 'void';
export type PaymentStatus = 'pending' | 'authorized' | 'captured' | 'failed' | 'voided' | 'refunded';
export type ActorType = 'user' | 'service' | 'system';

export interface OrdersPrincipal {
  sub: string;
  tenantId: string;
  roles: string[];
  scopes: string[];
  tokenType: 'user' | 'service';
}

export interface OrderRecord {
  id: string;
  tenantId: string;
  storeId: string;
  orderNumber: string;
  reservationKey: string | null;
  status: OrderStatus;
  currencyCode: string;
  subtotalMinor: number;
  taxTotalMinor: number;
  totalMinor: number;
  note: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderLineRecord {
  id: string;
  orderId: string;
  lineNo: number;
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number;
  lineSubtotalMinor: number;
  lineTaxMinor: number;
  lineTotalMinor: number;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface PaymentAttemptRecord {
  id: string;
  orderId: string;
  provider: string;
  providerPaymentId: string;
  idempotencyKey: string;
  paymentType: PaymentType;
  status: PaymentStatus;
  amountMinor: number;
  failureCode: string | null;
  failureMessage: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface OrderStatusHistoryRecord {
  id: string;
  orderId: string;
  previousStatus: OrderStatus | null;
  nextStatus: OrderStatus;
  reason: string;
  actorType: ActorType;
  actorId: string;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface OrderDetail extends OrderRecord {
  lines: OrderLineRecord[];
  payments: PaymentAttemptRecord[];
  statusHistory: OrderStatusHistoryRecord[];
  refundedMinor: number;
  capturedMinor: number;
}

export interface OrderLineInput {
  productId: string;
  sku: string;
  productName: string;
  quantity: number;
  unitPriceMinor: number;
  taxRateBps: number;
  metadata?: Record<string, unknown> | undefined;
}

export interface OrderTotals {
  subtotalMinor: number;
  taxTotalMinor: number;
  totalMinor: number;
  lines: Array<OrderLineInput & {
    lineNo: number;
    lineSubtotalMinor: number;
    lineTaxMinor: number;
    lineTotalMinor: number;
  }>;
}

export interface OutboxEventInput {
  topic: string;
  eventKey: string;
  payload: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

export const normalizeCurrencyCode = (value: string): string => value.trim().toUpperCase();
export const normalizeSku = (value: string): string => value.trim().toUpperCase();

const calculateLineAmounts = (
  quantity: number,
  unitPriceMinor: number,
  taxRateBps: number
): { subtotalMinor: number; taxMinor: number; totalMinor: number } => {
  const subtotalMinor = Math.round(quantity * unitPriceMinor);
  const taxMinor = Math.round((subtotalMinor * taxRateBps) / 10_000);

  return {
    subtotalMinor,
    taxMinor,
    totalMinor: subtotalMinor + taxMinor
  };
};

export const calculateOrderTotals = (lines: OrderLineInput[]): OrderTotals => {
  const normalizedLines = lines.map((line, index) => {
    const amounts = calculateLineAmounts(line.quantity, line.unitPriceMinor, line.taxRateBps);

    return {
      ...line,
      lineNo: index + 1,
      lineSubtotalMinor: amounts.subtotalMinor,
      lineTaxMinor: amounts.taxMinor,
      lineTotalMinor: amounts.totalMinor,
      sku: normalizeSku(line.sku)
    };
  });

  return normalizedLines.reduce<OrderTotals>(
    (accumulator, line) => ({
      lines: [...accumulator.lines, line],
      subtotalMinor: accumulator.subtotalMinor + line.lineSubtotalMinor,
      taxTotalMinor: accumulator.taxTotalMinor + line.lineTaxMinor,
      totalMinor: accumulator.totalMinor + line.lineTotalMinor
    }),
    {
      lines: [],
      subtotalMinor: 0,
      taxTotalMinor: 0,
      totalMinor: 0
    }
  );
};

export const capturedAmount = (payments: PaymentAttemptRecord[]): number =>
  payments
    .filter((payment) => payment.paymentType === 'capture' && payment.status === 'captured')
    .reduce((sum, payment) => sum + payment.amountMinor, 0);

export const refundedAmount = (payments: PaymentAttemptRecord[]): number =>
  payments
    .filter((payment) => payment.paymentType === 'refund' && payment.status === 'refunded')
    .reduce((sum, payment) => sum + payment.amountMinor, 0);
