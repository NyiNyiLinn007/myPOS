import type { PoolClient } from 'pg';

import type {
  SimulationScenario,
  SimulatorOperationRecord,
  SimulatorPaymentDetail,
  SimulatorPaymentRecord,
  SimulatorPaymentStatus,
  WebhookDeliveryRecord,
  WebhookType
} from '../../domain/models';
import type { PgDatabase } from '../database';

import type {
  CreateOperationInput,
  CreateSimulatorPaymentInput,
  CreateWebhookDeliveryInput,
  SimulatorRepository,
  UpdateSimulatorPaymentSnapshotInput
} from './contracts';

type PaymentRow = {
  id: string;
  provider_payment_id: string;
  merchant_order_id: string;
  payment_token: string;
  capture_mode: 'manual' | 'automatic';
  currency_code: string;
  status: SimulatorPaymentStatus;
  authorized_minor: string | number;
  captured_minor: string | number;
  refunded_minor: string | number;
  scenario: SimulationScenario;
  metadata: Record<string, unknown>;
  authorization_idempotency_key: string;
  created_at: Date;
  updated_at: Date;
};

type OperationRow = {
  id: string;
  payment_id: string;
  provider_operation_id: string;
  idempotency_key: string | null;
  operation_type: SimulatorOperationRecord['operationType'];
  status: SimulatorOperationRecord['status'];
  amount_minor: string | number;
  failure_code: string | null;
  failure_message: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
};

type DeliveryRow = {
  id: string;
  provider_payment_id: string;
  delivery_id: string;
  webhook_type: WebhookType;
  callback_url: string | null;
  delivery_status: 'queued' | 'delivered' | 'failed';
  response_status_code: number | null;
  payload: Record<string, unknown>;
  headers: Record<string, unknown>;
  created_at: Date;
};

export class PostgresSimulatorRepository implements SimulatorRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async createPayment(
    input: CreateSimulatorPaymentInput,
    client: PoolClient
  ): Promise<SimulatorPaymentRecord> {
    const result = await client.query<PaymentRow>(
      `
        INSERT INTO simulated_payments (
          provider_payment_id,
          merchant_order_id,
          payment_token,
          capture_mode,
          currency_code,
          status,
          authorized_minor,
          captured_minor,
          refunded_minor,
          scenario,
          metadata,
          authorization_idempotency_key
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11::JSONB, $12)
        RETURNING *
      `,
      [
        input.providerPaymentId,
        input.merchantOrderId,
        input.paymentToken,
        input.captureMode,
        input.currencyCode,
        input.status,
        input.authorizedMinor,
        input.capturedMinor,
        input.refundedMinor,
        JSON.stringify(input.scenario),
        JSON.stringify(input.metadata),
        input.authorizationIdempotencyKey
      ]
    );

    return mapPayment(result.rows[0]!);
  }

  public async findPaymentByAuthorizationIdempotency(
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<SimulatorPaymentRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<PaymentRow>(
      `
        SELECT *
        FROM simulated_payments
        WHERE authorization_idempotency_key = $1
      `,
      [idempotencyKey]
    );

    return result.rows[0] ? mapPayment(result.rows[0]) : null;
  }

  public async findPaymentByProviderPaymentIdForUpdate(
    providerPaymentId: string,
    client: PoolClient
  ): Promise<SimulatorPaymentRecord | null> {
    const result = await client.query<PaymentRow>(
      `
        SELECT *
        FROM simulated_payments
        WHERE provider_payment_id = $1
        FOR UPDATE
      `,
      [providerPaymentId]
    );

    return result.rows[0] ? mapPayment(result.rows[0]) : null;
  }

  public async updatePaymentSnapshot(
    input: UpdateSimulatorPaymentSnapshotInput,
    client: PoolClient
  ): Promise<SimulatorPaymentRecord> {
    const fields: string[] = [];
    const values: unknown[] = [];

    const append = (name: string, value: unknown) => {
      values.push(value);
      fields.push(`${name} = $${values.length}`);
    };

    if (input.status !== undefined) {
      append('status', input.status);
    }
    if (input.authorizedMinor !== undefined) {
      append('authorized_minor', input.authorizedMinor);
    }
    if (input.capturedMinor !== undefined) {
      append('captured_minor', input.capturedMinor);
    }
    if (input.refundedMinor !== undefined) {
      append('refunded_minor', input.refundedMinor);
    }

    values.push(input.paymentId);
    const result = await client.query<PaymentRow>(
      `
        UPDATE simulated_payments
        SET ${fields.join(', ')}
        WHERE id = $${values.length}
        RETURNING *
      `,
      values
    );

    return mapPayment(result.rows[0]!);
  }

  public async appendOperation(
    input: CreateOperationInput,
    client: PoolClient
  ): Promise<SimulatorOperationRecord> {
    const result = await client.query<OperationRow>(
      `
        INSERT INTO simulated_payment_operations (
          payment_id,
          provider_operation_id,
          idempotency_key,
          operation_type,
          status,
          amount_minor,
          failure_code,
          failure_message,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::JSONB)
        RETURNING *
      `,
      [
        input.paymentId,
        input.providerOperationId,
        input.idempotencyKey,
        input.operationType,
        input.status,
        input.amountMinor,
        input.failureCode,
        input.failureMessage,
        JSON.stringify(input.metadata)
      ]
    );

    return mapOperation(result.rows[0]!);
  }

  public async findOperationByIdempotency(
    paymentId: string,
    operationType: SimulatorOperationRecord['operationType'],
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<SimulatorOperationRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<OperationRow>(
      `
        SELECT *
        FROM simulated_payment_operations
        WHERE payment_id = $1 AND operation_type = $2 AND idempotency_key = $3
      `,
      [paymentId, operationType, idempotencyKey]
    );

    return result.rows[0] ? mapOperation(result.rows[0]) : null;
  }

  public async getPaymentDetail(
    providerPaymentId: string,
    client?: PoolClient
  ): Promise<SimulatorPaymentDetail | null> {
    const executor = client ?? this.database.pool;
    const paymentResult = await executor.query<PaymentRow>(
      `
        SELECT *
        FROM simulated_payments
        WHERE provider_payment_id = $1
      `,
      [providerPaymentId]
    );
    const payment = paymentResult.rows[0];

    if (!payment) {
      return null;
    }

    const operationsResult = await executor.query<OperationRow>(
      `
        SELECT *
        FROM simulated_payment_operations
        WHERE payment_id = $1
        ORDER BY created_at ASC
      `,
      [payment.id]
    );

    return {
      ...mapPayment(payment),
      operations: operationsResult.rows.map(mapOperation)
    };
  }

  public async createWebhookDelivery(
    input: CreateWebhookDeliveryInput,
    client: PoolClient
  ): Promise<WebhookDeliveryRecord> {
    const result = await client.query<DeliveryRow>(
      `
        INSERT INTO simulated_webhook_deliveries (
          provider_payment_id,
          delivery_id,
          webhook_type,
          callback_url,
          delivery_status,
          response_status_code,
          payload,
          headers
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7::JSONB, $8::JSONB)
        RETURNING *
      `,
      [
        input.providerPaymentId,
        input.deliveryId,
        input.webhookType,
        input.callbackUrl,
        input.deliveryStatus,
        input.responseStatusCode,
        JSON.stringify(input.payload),
        JSON.stringify(input.headers)
      ]
    );

    return mapDelivery(result.rows[0]!);
  }
}

const mapPayment = (row: PaymentRow): SimulatorPaymentRecord => ({
  authorizedMinor: Number(row.authorized_minor),
  captureMode: row.capture_mode,
  capturedMinor: Number(row.captured_minor),
  createdAt: row.created_at,
  currencyCode: row.currency_code,
  id: row.id,
  merchantOrderId: row.merchant_order_id,
  metadata: row.metadata,
  paymentToken: row.payment_token,
  providerPaymentId: row.provider_payment_id,
  refundedMinor: Number(row.refunded_minor),
  scenario: row.scenario,
  status: row.status,
  updatedAt: row.updated_at
});

const mapOperation = (row: OperationRow): SimulatorOperationRecord => ({
  amountMinor: Number(row.amount_minor),
  createdAt: row.created_at,
  failureCode: row.failure_code,
  failureMessage: row.failure_message,
  id: row.id,
  idempotencyKey: row.idempotency_key,
  metadata: row.metadata,
  operationType: row.operation_type,
  paymentId: row.payment_id,
  providerOperationId: row.provider_operation_id,
  status: row.status
});

const mapDelivery = (row: DeliveryRow): WebhookDeliveryRecord => ({
  callbackUrl: row.callback_url,
  createdAt: row.created_at,
  deliveryId: row.delivery_id,
  deliveryStatus: row.delivery_status,
  headers: row.headers,
  id: row.id,
  payload: row.payload,
  providerPaymentId: row.provider_payment_id,
  responseStatusCode: row.response_status_code,
  webhookType: row.webhook_type
});
