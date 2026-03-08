import type { PoolClient } from 'pg';
import { randomUUID } from 'crypto';

import type { ApplicationContext } from '../../src/application/context';
import {
  capturedAmount,
  refundedAmount,
  type OrderDetail,
  type OrderLineRecord,
  type OrderRecord,
  type OrderStatusHistoryRecord,
  type PaymentAttemptRecord
} from '../../src/domain/models';
import { PgDatabase } from '../../src/infra/database';
import { OrdersMetrics } from '../../src/infra/metrics';
import { TokenVerifier } from '../../src/infra/token-verifier';
import type {
  CreateOrderInput,
  CreatePaymentAttemptInput,
  CreateStatusHistoryInput,
  OrdersRepository,
  OutboxRepository,
  ReplaceOrderLinesInput,
  UpdateOrderSnapshotInput
} from '../../src/infra/repositories/contracts';
import { createTestConfig } from './base-config';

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

export class InMemoryOrdersRepository implements OrdersRepository {
  public readonly orders = new Map<string, OrderRecord>();
  public readonly lines = new Map<string, OrderLineRecord[]>();
  public readonly payments = new Map<string, PaymentAttemptRecord[]>();
  public readonly history = new Map<string, OrderStatusHistoryRecord[]>();

  public async createOrder(input: CreateOrderInput): Promise<OrderRecord> {
    if (
      [...this.orders.values()].some(
        (order) => order.tenantId === input.tenantId && order.orderNumber === input.orderNumber
      )
    ) {
      throw { code: '23505' };
    }

    const order: OrderRecord = {
      createdAt: new Date(),
      createdBy: input.createdBy,
      currencyCode: input.currencyCode,
      id: randomUUID(),
      note: input.note,
      orderNumber: input.orderNumber,
      reservationKey: null,
      status: 'draft',
      storeId: input.storeId,
      subtotalMinor: 0,
      taxTotalMinor: 0,
      tenantId: input.tenantId,
      totalMinor: 0,
      updatedAt: new Date()
    };

    this.orders.set(order.id, order);
    this.lines.set(order.id, []);
    this.payments.set(order.id, []);
    this.history.set(order.id, []);

    return order;
  }

  public async findOrderById(tenantId: string, orderId: string): Promise<OrderRecord | null> {
    const order = this.orders.get(orderId);
    return order && order.tenantId === tenantId ? { ...order } : null;
  }

  public async findOrderByIdForUpdate(
    tenantId: string,
    orderId: string
  ): Promise<OrderRecord | null> {
    return this.findOrderById(tenantId, orderId);
  }

  public async replaceOrderLines(input: ReplaceOrderLinesInput): Promise<OrderLineRecord[]> {
    const current: OrderLineRecord[] = input.lines.map((line) => ({
      createdAt: new Date(),
      id: randomUUID(),
      lineNo: line.lineNo,
      lineSubtotalMinor: line.lineSubtotalMinor,
      lineTaxMinor: line.lineTaxMinor,
      lineTotalMinor: line.lineTotalMinor,
      metadata: line.metadata ?? {},
      orderId: input.orderId,
      productId: line.productId,
      productName: line.productName,
      quantity: line.quantity,
      sku: line.sku,
      taxRateBps: line.taxRateBps,
      unitPriceMinor: line.unitPriceMinor
    }));

    this.lines.set(input.orderId, current);
    return current;
  }

  public async updateOrderSnapshot(input: UpdateOrderSnapshotInput): Promise<OrderRecord> {
    const order = this.orders.get(input.orderId);

    if (!order) {
      throw new Error('Order not found.');
    }

    if (input.status !== undefined) {
      order.status = input.status;
    }
    if (input.reservationKey !== undefined) {
      order.reservationKey = input.reservationKey;
    }
    if (input.subtotalMinor !== undefined) {
      order.subtotalMinor = input.subtotalMinor;
    }
    if (input.taxTotalMinor !== undefined) {
      order.taxTotalMinor = input.taxTotalMinor;
    }
    if (input.totalMinor !== undefined) {
      order.totalMinor = input.totalMinor;
    }
    order.updatedAt = new Date();

    return { ...order };
  }

  public async createPaymentAttempt(
    input: CreatePaymentAttemptInput
  ): Promise<PaymentAttemptRecord> {
    const record: PaymentAttemptRecord = {
      amountMinor: input.amountMinor,
      createdAt: new Date(),
      failureCode: input.failureCode,
      failureMessage: input.failureMessage,
      id: randomUUID(),
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata,
      orderId: input.orderId,
      paymentType: input.paymentType,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      status: input.status,
      updatedAt: new Date()
    };

    const list = this.payments.get(input.orderId) ?? [];
    list.push(record);
    this.payments.set(input.orderId, list);

    return record;
  }

  public async findPaymentAttemptByIdempotency(
    orderId: string,
    idempotencyKey: string
  ): Promise<PaymentAttemptRecord | null> {
    return (
      this.payments
        .get(orderId)
        ?.find((payment) => payment.idempotencyKey === idempotencyKey) ?? null
    );
  }

  public async appendStatusHistory(
    input: CreateStatusHistoryInput
  ): Promise<OrderStatusHistoryRecord> {
    const record: OrderStatusHistoryRecord = {
      actorId: input.actorId,
      actorType: input.actorType,
      createdAt: new Date(),
      id: randomUUID(),
      metadata: input.metadata,
      nextStatus: input.nextStatus,
      orderId: input.orderId,
      previousStatus: input.previousStatus,
      reason: input.reason
    };

    const list = this.history.get(input.orderId) ?? [];
    list.push(record);
    this.history.set(input.orderId, list);

    return record;
  }

  public async getOrderDetail(tenantId: string, orderId: string): Promise<OrderDetail | null> {
    const order = await this.findOrderById(tenantId, orderId);

    if (!order) {
      return null;
    }

    const lines = [...(this.lines.get(orderId) ?? [])];
    const payments = [...(this.payments.get(orderId) ?? [])];
    const statusHistory = [...(this.history.get(orderId) ?? [])];

    return {
      ...order,
      capturedMinor: capturedAmount(payments),
      lines,
      payments,
      refundedMinor: refundedAmount(payments),
      statusHistory
    };
  }
}

export class InMemoryOutboxRepository implements OutboxRepository {
  public readonly items: Array<{ topic: string; eventKey: string; payload: Record<string, unknown> }> = [];

  public async enqueue(input: { topic: string; eventKey: string; payload: Record<string, unknown> }): Promise<void> {
    this.items.push(input);
  }
}

export interface OrdersUnitTestContext {
  context: ApplicationContext;
  orders: InMemoryOrdersRepository;
  outbox: InMemoryOutboxRepository;
}

export const createUnitTestContext = (): OrdersUnitTestContext => {
  const config = createTestConfig();
  const orders = new InMemoryOrdersRepository();
  const outbox = new InMemoryOutboxRepository();

  return {
    context: {
      config,
      database: new FakeDatabase() as unknown as PgDatabase,
      metrics: new OrdersMetrics(),
      repositories: {
        orders,
        outbox
      },
      tokenVerifier: new TokenVerifier(config)
    },
    orders,
    outbox
  };
};
