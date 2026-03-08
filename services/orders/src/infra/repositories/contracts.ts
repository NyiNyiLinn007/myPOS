import type { PoolClient } from 'pg';

import type {
  OrderDetail,
  OrderLineInput,
  OrderLineRecord,
  OrderRecord,
  OrderStatus,
  OrderStatusHistoryRecord,
  OutboxEventInput,
  PaymentAttemptRecord,
  PaymentStatus,
  PaymentType
} from '../../domain/models';

export interface CreateOrderInput {
  tenantId: string;
  storeId: string;
  orderNumber: string;
  currencyCode: string;
  note: string | null;
  createdBy: string;
}

export interface ReplaceOrderLinesInput {
  orderId: string;
  lines: Array<OrderLineInput & {
    lineNo: number;
    lineSubtotalMinor: number;
    lineTaxMinor: number;
    lineTotalMinor: number;
  }>;
}

export interface UpdateOrderSnapshotInput {
  orderId: string;
  status?: OrderStatus | undefined;
  reservationKey?: string | null | undefined;
  subtotalMinor?: number | undefined;
  taxTotalMinor?: number | undefined;
  totalMinor?: number | undefined;
}

export interface CreatePaymentAttemptInput {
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
}

export interface CreateStatusHistoryInput {
  orderId: string;
  previousStatus: OrderStatus | null;
  nextStatus: OrderStatus;
  reason: string;
  actorType: 'user' | 'service' | 'system';
  actorId: string;
  metadata: Record<string, unknown>;
}

export interface OrdersRepository {
  createOrder(input: CreateOrderInput, client?: PoolClient): Promise<OrderRecord>;
  findOrderById(
    tenantId: string,
    orderId: string,
    client?: PoolClient
  ): Promise<OrderRecord | null>;
  findOrderByIdForUpdate(
    tenantId: string,
    orderId: string,
    client: PoolClient
  ): Promise<OrderRecord | null>;
  replaceOrderLines(
    input: ReplaceOrderLinesInput,
    client: PoolClient
  ): Promise<OrderLineRecord[]>;
  updateOrderSnapshot(
    input: UpdateOrderSnapshotInput,
    client: PoolClient
  ): Promise<OrderRecord>;
  createPaymentAttempt(
    input: CreatePaymentAttemptInput,
    client: PoolClient
  ): Promise<PaymentAttemptRecord>;
  findPaymentAttemptByIdempotency(
    orderId: string,
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<PaymentAttemptRecord | null>;
  appendStatusHistory(
    input: CreateStatusHistoryInput,
    client: PoolClient
  ): Promise<OrderStatusHistoryRecord>;
  getOrderDetail(
    tenantId: string,
    orderId: string,
    client?: PoolClient
  ): Promise<OrderDetail | null>;
}

export interface OutboxRepository {
  enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void>;
}
