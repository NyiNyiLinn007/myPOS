import type { PoolClient } from 'pg';

import {
  capturedAmount,
  refundedAmount,
  type OrderDetail,
  type OrderLineRecord,
  type OrderRecord,
  type OrderStatusHistoryRecord,
  type PaymentAttemptRecord
} from '../../domain/models';
import type { PgDatabase } from '../database';
import type {
  CreateOrderInput,
  CreatePaymentAttemptInput,
  CreateStatusHistoryInput,
  OrdersRepository,
  ReplaceOrderLinesInput,
  UpdateOrderSnapshotInput
} from './contracts';

interface OrderRow {
  id: string;
  tenant_id: string;
  store_id: string;
  order_number: string;
  reservation_key: string | null;
  status: OrderRecord['status'];
  currency_code: string;
  subtotal_minor: string;
  tax_total_minor: string;
  total_minor: string;
  note: string | null;
  created_by: string;
  created_at: Date;
  updated_at: Date;
}

interface OrderLineRow {
  id: string;
  order_id: string;
  line_no: number;
  product_id: string;
  sku: string;
  product_name: string;
  quantity: string;
  unit_price_minor: string;
  tax_rate_bps: number;
  line_subtotal_minor: string;
  line_tax_minor: string;
  line_total_minor: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

interface PaymentAttemptRow {
  id: string;
  order_id: string;
  provider: string;
  provider_payment_id: string;
  idempotency_key: string;
  payment_type: PaymentAttemptRecord['paymentType'];
  status: PaymentAttemptRecord['status'];
  amount_minor: string;
  failure_code: string | null;
  failure_message: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

interface StatusHistoryRow {
  id: string;
  order_id: string;
  previous_status: OrderRecord['status'] | null;
  next_status: OrderRecord['status'];
  reason: string;
  actor_type: 'user' | 'service' | 'system';
  actor_id: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

const mapOrderRow = (row: OrderRow): OrderRecord => ({
  createdAt: row.created_at,
  createdBy: row.created_by,
  currencyCode: row.currency_code,
  id: row.id,
  note: row.note,
  orderNumber: row.order_number,
  reservationKey: row.reservation_key,
  status: row.status,
  storeId: row.store_id,
  subtotalMinor: Number(row.subtotal_minor),
  taxTotalMinor: Number(row.tax_total_minor),
  tenantId: row.tenant_id,
  totalMinor: Number(row.total_minor),
  updatedAt: row.updated_at
});

const mapLineRow = (row: OrderLineRow): OrderLineRecord => ({
  createdAt: row.created_at,
  id: row.id,
  lineNo: row.line_no,
  lineSubtotalMinor: Number(row.line_subtotal_minor),
  lineTaxMinor: Number(row.line_tax_minor),
  lineTotalMinor: Number(row.line_total_minor),
  metadata: row.metadata,
  orderId: row.order_id,
  productId: row.product_id,
  productName: row.product_name,
  quantity: Number(row.quantity),
  sku: row.sku,
  taxRateBps: row.tax_rate_bps,
  unitPriceMinor: Number(row.unit_price_minor)
});

const mapPaymentRow = (row: PaymentAttemptRow): PaymentAttemptRecord => ({
  amountMinor: Number(row.amount_minor),
  createdAt: row.created_at,
  failureCode: row.failure_code,
  failureMessage: row.failure_message,
  id: row.id,
  idempotencyKey: row.idempotency_key,
  metadata: row.metadata,
  orderId: row.order_id,
  paymentType: row.payment_type,
  provider: row.provider,
  providerPaymentId: row.provider_payment_id,
  status: row.status,
  updatedAt: row.updated_at
});

const mapStatusRow = (row: StatusHistoryRow): OrderStatusHistoryRecord => ({
  actorId: row.actor_id,
  actorType: row.actor_type,
  createdAt: row.created_at,
  id: row.id,
  metadata: row.metadata,
  nextStatus: row.next_status,
  orderId: row.order_id,
  previousStatus: row.previous_status,
  reason: row.reason
});

export class PostgresOrdersRepository implements OrdersRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async createOrder(input: CreateOrderInput, client?: PoolClient): Promise<OrderRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<OrderRow>(
      `
        INSERT INTO orders (
          tenant_id,
          store_id,
          order_number,
          status,
          currency_code,
          note,
          created_by
        )
        VALUES ($1, $2, $3, 'draft', $4, $5, $6)
        RETURNING
          id,
          tenant_id,
          store_id,
          order_number,
          reservation_key,
          status,
          currency_code,
          subtotal_minor::TEXT AS subtotal_minor,
          tax_total_minor::TEXT AS tax_total_minor,
          total_minor::TEXT AS total_minor,
          note,
          created_by,
          created_at,
          updated_at
      `,
      [
        input.tenantId,
        input.storeId,
        input.orderNumber,
        input.currencyCode,
        input.note,
        input.createdBy
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Order insert did not return a row.');
    }

    return mapOrderRow(row);
  }

  public async findOrderById(
    tenantId: string,
    orderId: string,
    client?: PoolClient
  ): Promise<OrderRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<OrderRow>(
      `
        SELECT
          id,
          tenant_id,
          store_id,
          order_number,
          reservation_key,
          status,
          currency_code,
          subtotal_minor::TEXT AS subtotal_minor,
          tax_total_minor::TEXT AS tax_total_minor,
          total_minor::TEXT AS total_minor,
          note,
          created_by,
          created_at,
          updated_at
        FROM orders
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, orderId]
    );

    return result.rows[0] ? mapOrderRow(result.rows[0]) : null;
  }

  public async findOrderByIdForUpdate(
    tenantId: string,
    orderId: string,
    client: PoolClient
  ): Promise<OrderRecord | null> {
    const result = await client.query<OrderRow>(
      `
        SELECT
          id,
          tenant_id,
          store_id,
          order_number,
          reservation_key,
          status,
          currency_code,
          subtotal_minor::TEXT AS subtotal_minor,
          tax_total_minor::TEXT AS tax_total_minor,
          total_minor::TEXT AS total_minor,
          note,
          created_by,
          created_at,
          updated_at
        FROM orders
        WHERE tenant_id = $1 AND id = $2
        FOR UPDATE
      `,
      [tenantId, orderId]
    );

    return result.rows[0] ? mapOrderRow(result.rows[0]) : null;
  }

  public async replaceOrderLines(
    input: ReplaceOrderLinesInput,
    client: PoolClient
  ): Promise<OrderLineRecord[]> {
    await client.query('DELETE FROM order_line_items WHERE order_id = $1', [input.orderId]);

    const inserted: OrderLineRecord[] = [];

    for (const line of input.lines) {
      const result = await client.query<OrderLineRow>(
        `
          INSERT INTO order_line_items (
            order_id,
            line_no,
            product_id,
            sku,
            product_name,
            quantity,
            unit_price_minor,
            tax_rate_bps,
            line_subtotal_minor,
            line_tax_minor,
            line_total_minor,
            metadata
          )
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::JSONB)
          RETURNING
            id,
            order_id,
            line_no,
            product_id,
            sku,
            product_name,
            quantity::TEXT AS quantity,
            unit_price_minor::TEXT AS unit_price_minor,
            tax_rate_bps,
            line_subtotal_minor::TEXT AS line_subtotal_minor,
            line_tax_minor::TEXT AS line_tax_minor,
            line_total_minor::TEXT AS line_total_minor,
            metadata,
            created_at
        `,
        [
          input.orderId,
          line.lineNo,
          line.productId,
          line.sku,
          line.productName,
          line.quantity,
          line.unitPriceMinor,
          line.taxRateBps,
          line.lineSubtotalMinor,
          line.lineTaxMinor,
          line.lineTotalMinor,
          JSON.stringify(line.metadata ?? {})
        ]
      );

      const row = result.rows[0];
      if (!row) {
        throw new Error('Order line insert did not return a row.');
      }

      inserted.push(mapLineRow(row));
    }

    return inserted;
  }

  public async updateOrderSnapshot(
    input: UpdateOrderSnapshotInput,
    client: PoolClient
  ): Promise<OrderRecord> {
    const result = await client.query<OrderRow>(
      `
        UPDATE orders
        SET
          status = COALESCE($2, status),
          reservation_key = COALESCE($3, reservation_key),
          subtotal_minor = COALESCE($4, subtotal_minor),
          tax_total_minor = COALESCE($5, tax_total_minor),
          total_minor = COALESCE($6, total_minor)
        WHERE id = $1
        RETURNING
          id,
          tenant_id,
          store_id,
          order_number,
          reservation_key,
          status,
          currency_code,
          subtotal_minor::TEXT AS subtotal_minor,
          tax_total_minor::TEXT AS tax_total_minor,
          total_minor::TEXT AS total_minor,
          note,
          created_by,
          created_at,
          updated_at
      `,
      [
        input.orderId,
        input.status ?? null,
        input.reservationKey ?? null,
        input.subtotalMinor ?? null,
        input.taxTotalMinor ?? null,
        input.totalMinor ?? null
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Order update did not return a row.');
    }

    return mapOrderRow(row);
  }

  public async createPaymentAttempt(
    input: CreatePaymentAttemptInput,
    client: PoolClient
  ): Promise<PaymentAttemptRecord> {
    const result = await client.query<PaymentAttemptRow>(
      `
        INSERT INTO payment_attempts (
          order_id,
          provider,
          provider_payment_id,
          idempotency_key,
          payment_type,
          status,
          amount_minor,
          failure_code,
          failure_message,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB)
        RETURNING
          id,
          order_id,
          provider,
          provider_payment_id,
          idempotency_key,
          payment_type,
          status,
          amount_minor::TEXT AS amount_minor,
          failure_code,
          failure_message,
          metadata,
          created_at,
          updated_at
      `,
      [
        input.orderId,
        input.provider,
        input.providerPaymentId,
        input.idempotencyKey,
        input.paymentType,
        input.status,
        input.amountMinor,
        input.failureCode,
        input.failureMessage,
        JSON.stringify(input.metadata)
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Payment attempt insert did not return a row.');
    }

    return mapPaymentRow(row);
  }

  public async findPaymentAttemptByIdempotency(
    orderId: string,
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<PaymentAttemptRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<PaymentAttemptRow>(
      `
        SELECT
          id,
          order_id,
          provider,
          provider_payment_id,
          idempotency_key,
          payment_type,
          status,
          amount_minor::TEXT AS amount_minor,
          failure_code,
          failure_message,
          metadata,
          created_at,
          updated_at
        FROM payment_attempts
        WHERE order_id = $1 AND idempotency_key = $2
      `,
      [orderId, idempotencyKey]
    );

    return result.rows[0] ? mapPaymentRow(result.rows[0]) : null;
  }

  public async appendStatusHistory(
    input: CreateStatusHistoryInput,
    client: PoolClient
  ): Promise<OrderStatusHistoryRecord> {
    const result = await client.query<StatusHistoryRow>(
      `
        INSERT INTO order_status_history (
          order_id,
          previous_status,
          next_status,
          reason,
          actor_type,
          actor_id,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB)
        RETURNING
          id,
          order_id,
          previous_status,
          next_status,
          reason,
          actor_type,
          actor_id,
          metadata,
          created_at
      `,
      [
        input.orderId,
        input.previousStatus,
        input.nextStatus,
        input.reason,
        input.actorType,
        input.actorId,
        JSON.stringify(input.metadata)
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Status history insert did not return a row.');
    }

    return mapStatusRow(row);
  }

  public async getOrderDetail(
    tenantId: string,
    orderId: string,
    client?: PoolClient
  ): Promise<OrderDetail | null> {
    const executor = client ?? this.database.pool;
    const order = await this.findOrderById(tenantId, orderId, client);

    if (!order) {
      return null;
    }

    const [linesResult, paymentsResult, historyResult] = await Promise.all([
      executor.query<OrderLineRow>(
        `
          SELECT
            id,
            order_id,
            line_no,
            product_id,
            sku,
            product_name,
            quantity::TEXT AS quantity,
            unit_price_minor::TEXT AS unit_price_minor,
            tax_rate_bps,
            line_subtotal_minor::TEXT AS line_subtotal_minor,
            line_tax_minor::TEXT AS line_tax_minor,
            line_total_minor::TEXT AS line_total_minor,
            metadata,
            created_at
          FROM order_line_items
          WHERE order_id = $1
          ORDER BY line_no ASC
        `,
        [orderId]
      ),
      executor.query<PaymentAttemptRow>(
        `
          SELECT
            id,
            order_id,
            provider,
            provider_payment_id,
            idempotency_key,
            payment_type,
            status,
            amount_minor::TEXT AS amount_minor,
            failure_code,
            failure_message,
            metadata,
            created_at,
            updated_at
          FROM payment_attempts
          WHERE order_id = $1
          ORDER BY created_at ASC
        `,
        [orderId]
      ),
      executor.query<StatusHistoryRow>(
        `
          SELECT
            id,
            order_id,
            previous_status,
            next_status,
            reason,
            actor_type,
            actor_id,
            metadata,
            created_at
          FROM order_status_history
          WHERE order_id = $1
          ORDER BY created_at ASC
        `,
        [orderId]
      )
    ]);

    const lines = linesResult.rows.map((row) => mapLineRow(row));
    const payments = paymentsResult.rows.map((row) => mapPaymentRow(row));
    const statusHistory = historyResult.rows.map((row) => mapStatusRow(row));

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
