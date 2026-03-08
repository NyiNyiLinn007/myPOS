import type { PoolClient } from 'pg';

import type {
  PaymentDetail,
  PaymentOperationRecord,
  PaymentProviderName,
  PaymentRecord,
  PaymentTokenRecord,
  ProviderWebhookEventRecord
} from '../../domain/models';
import type { PgDatabase } from '../database';

import type {
  CreatePaymentInput,
  CreatePaymentOperationInput,
  CreatePaymentTokenInput,
  PaymentsRepository,
  RecordWebhookDeliveryInput,
  UpdatePaymentSnapshotInput
} from './contracts';

type PaymentTokenRow = {
  id: string;
  tenant_id: string;
  provider: PaymentProviderName;
  provider_token: string;
  customer_reference: string | null;
  reusable: boolean;
  card_brand: string | null;
  card_last4: string | null;
  exp_month: number | null;
  exp_year: number | null;
  metadata: Record<string, unknown>;
  created_by: string;
  created_at: Date;
  updated_at: Date;
  revoked_at: Date | null;
};

type PaymentRow = {
  id: string;
  tenant_id: string;
  order_id: string;
  store_id: string;
  payment_token_id: string;
  provider: PaymentProviderName;
  provider_payment_id: string;
  status: PaymentRecord['status'];
  capture_mode: PaymentRecord['captureMode'];
  currency_code: string;
  authorized_minor: string | number;
  captured_minor: string | number;
  refunded_minor: string | number;
  last_failure_code: string | null;
  last_failure_message: string | null;
  metadata: Record<string, unknown>;
  created_by: string;
  authorization_idempotency_key: string;
  created_at: Date;
  updated_at: Date;
};

type PaymentOperationRow = {
  id: string;
  payment_id: string;
  provider_operation_id: string | null;
  idempotency_key: string | null;
  operation_type: PaymentOperationRecord['operationType'];
  status: PaymentOperationRecord['status'];
  amount_minor: string | number;
  failure_code: string | null;
  failure_message: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
};

type WebhookEventRow = {
  id: string;
  provider: PaymentProviderName;
  delivery_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: Date;
};

export class PostgresPaymentsRepository implements PaymentsRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async createPaymentToken(
    input: CreatePaymentTokenInput,
    client?: PoolClient
  ): Promise<PaymentTokenRecord> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<PaymentTokenRow>(
      `
        INSERT INTO payment_tokens (
          tenant_id,
          provider,
          provider_token,
          customer_reference,
          reusable,
          card_brand,
          card_last4,
          exp_month,
          exp_year,
          metadata,
          created_by
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::JSONB, $11)
        RETURNING *
      `,
      [
        input.tenantId,
        input.provider,
        input.providerToken,
        input.customerReference,
        input.reusable,
        input.cardBrand,
        input.cardLast4,
        input.expMonth,
        input.expYear,
        JSON.stringify(input.metadata),
        input.createdBy
      ]
    );

    return mapPaymentToken(result.rows[0]!);
  }

  public async getPaymentTokenById(
    tenantId: string,
    paymentTokenId: string,
    client?: PoolClient
  ): Promise<PaymentTokenRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<PaymentTokenRow>(
      `
        SELECT *
        FROM payment_tokens
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, paymentTokenId]
    );

    return result.rows[0] ? mapPaymentToken(result.rows[0]) : null;
  }

  public async createPayment(input: CreatePaymentInput, client: PoolClient): Promise<PaymentRecord> {
    const result = await client.query<PaymentRow>(
      `
        INSERT INTO payments (
          tenant_id,
          order_id,
          store_id,
          payment_token_id,
          provider,
          provider_payment_id,
          status,
          capture_mode,
          currency_code,
          authorized_minor,
          captured_minor,
          refunded_minor,
          last_failure_code,
          last_failure_message,
          metadata,
          created_by,
          authorization_idempotency_key
        )
        VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15::JSONB, $16, $17
        )
        RETURNING *
      `,
      [
        input.tenantId,
        input.orderId,
        input.storeId,
        input.paymentTokenId,
        input.provider,
        input.providerPaymentId,
        input.status,
        input.captureMode,
        input.currencyCode,
        input.authorizedMinor,
        input.capturedMinor,
        input.refundedMinor,
        input.lastFailureCode,
        input.lastFailureMessage,
        JSON.stringify(input.metadata),
        input.createdBy,
        input.authorizationIdempotencyKey
      ]
    );

    return mapPayment(result.rows[0]!);
  }

  public async findPaymentByIdForUpdate(
    tenantId: string,
    paymentId: string,
    client: PoolClient
  ): Promise<PaymentRecord | null> {
    const result = await client.query<PaymentRow>(
      `
        SELECT *
        FROM payments
        WHERE tenant_id = $1 AND id = $2
        FOR UPDATE
      `,
      [tenantId, paymentId]
    );

    return result.rows[0] ? mapPayment(result.rows[0]) : null;
  }

  public async findPaymentByProviderPaymentId(
    provider: PaymentProviderName,
    providerPaymentId: string,
    client?: PoolClient
  ): Promise<PaymentRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<PaymentRow>(
      `
        SELECT *
        FROM payments
        WHERE provider = $1 AND provider_payment_id = $2
      `,
      [provider, providerPaymentId]
    );

    return result.rows[0] ? mapPayment(result.rows[0]) : null;
  }

  public async findPaymentByAuthorizationIdempotency(
    tenantId: string,
    provider: PaymentProviderName,
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<PaymentRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<PaymentRow>(
      `
        SELECT *
        FROM payments
        WHERE tenant_id = $1 AND provider = $2 AND authorization_idempotency_key = $3
      `,
      [tenantId, provider, idempotencyKey]
    );

    return result.rows[0] ? mapPayment(result.rows[0]) : null;
  }

  public async updatePaymentSnapshot(
    input: UpdatePaymentSnapshotInput,
    client: PoolClient
  ): Promise<PaymentRecord> {
    const fields: string[] = [];
    const values: unknown[] = [];

    const appendField = (name: string, value: unknown) => {
      values.push(value);
      fields.push(`${name} = $${values.length}`);
    };

    if (input.status !== undefined) {
      appendField('status', input.status);
    }
    if (input.authorizedMinor !== undefined) {
      appendField('authorized_minor', input.authorizedMinor);
    }
    if (input.capturedMinor !== undefined) {
      appendField('captured_minor', input.capturedMinor);
    }
    if (input.refundedMinor !== undefined) {
      appendField('refunded_minor', input.refundedMinor);
    }
    if (input.lastFailureCode !== undefined) {
      appendField('last_failure_code', input.lastFailureCode);
    }
    if (input.lastFailureMessage !== undefined) {
      appendField('last_failure_message', input.lastFailureMessage);
    }

    values.push(input.paymentId);
    const result = await client.query<PaymentRow>(
      `
        UPDATE payments
        SET ${fields.join(', ')}
        WHERE id = $${values.length}
        RETURNING *
      `,
      values
    );

    return mapPayment(result.rows[0]!);
  }

  public async appendPaymentOperation(
    input: CreatePaymentOperationInput,
    client: PoolClient
  ): Promise<PaymentOperationRecord> {
    const result = await client.query<PaymentOperationRow>(
      `
        INSERT INTO payment_operations (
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

  public async findPaymentOperationByIdempotency(
    paymentId: string,
    operationType: PaymentOperationRecord['operationType'],
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<PaymentOperationRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<PaymentOperationRow>(
      `
        SELECT *
        FROM payment_operations
        WHERE payment_id = $1 AND operation_type = $2 AND idempotency_key = $3
      `,
      [paymentId, operationType, idempotencyKey]
    );

    return result.rows[0] ? mapOperation(result.rows[0]) : null;
  }

  public async getPaymentDetail(
    tenantId: string,
    paymentId: string,
    client?: PoolClient
  ): Promise<PaymentDetail | null> {
    const executor = client ?? this.database.pool;
    const paymentResult = await executor.query<PaymentRow>(
      `
        SELECT *
        FROM payments
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, paymentId]
    );
    const paymentRow = paymentResult.rows[0];

    if (!paymentRow) {
      return null;
    }

    const tokenResult = await executor.query<PaymentTokenRow>(
      `
        SELECT *
        FROM payment_tokens
        WHERE id = $1
      `,
      [paymentRow.payment_token_id]
    );
    const operationResult = await executor.query<PaymentOperationRow>(
      `
        SELECT *
        FROM payment_operations
        WHERE payment_id = $1
        ORDER BY created_at ASC
      `,
      [paymentId]
    );

    return {
      ...mapPayment(paymentRow),
      operations: operationResult.rows.map(mapOperation),
      token: mapPaymentToken(tokenResult.rows[0]!)
    };
  }

  public async hasWebhookDelivery(
    provider: PaymentProviderName,
    deliveryId: string,
    client?: PoolClient
  ): Promise<boolean> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<{ exists: boolean }>(
      `
        SELECT EXISTS (
          SELECT 1
          FROM provider_webhook_events
          WHERE provider = $1 AND delivery_id = $2
        ) AS exists
      `,
      [provider, deliveryId]
    );

    return result.rows[0]?.exists ?? false;
  }

  public async recordWebhookDelivery(
    input: RecordWebhookDeliveryInput,
    client: PoolClient
  ): Promise<ProviderWebhookEventRecord> {
    const result = await client.query<WebhookEventRow>(
      `
        INSERT INTO provider_webhook_events (
          provider,
          delivery_id,
          event_type,
          payload
        )
        VALUES ($1, $2, $3, $4::JSONB)
        RETURNING *
      `,
      [input.provider, input.deliveryId, input.eventType, JSON.stringify(input.payload)]
    );

    return mapWebhookEvent(result.rows[0]!);
  }
}

const mapPaymentToken = (row: PaymentTokenRow): PaymentTokenRecord => ({
  cardBrand: row.card_brand,
  cardLast4: row.card_last4,
  createdAt: row.created_at,
  createdBy: row.created_by,
  customerReference: row.customer_reference,
  expMonth: row.exp_month,
  expYear: row.exp_year,
  id: row.id,
  metadata: row.metadata,
  provider: row.provider,
  providerToken: row.provider_token,
  reusable: row.reusable,
  revokedAt: row.revoked_at,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

const mapPayment = (row: PaymentRow): PaymentRecord => ({
  authorizedMinor: Number(row.authorized_minor),
  captureMode: row.capture_mode,
  capturedMinor: Number(row.captured_minor),
  createdAt: row.created_at,
  createdBy: row.created_by,
  currencyCode: row.currency_code,
  id: row.id,
  lastFailureCode: row.last_failure_code,
  lastFailureMessage: row.last_failure_message,
  metadata: row.metadata,
  orderId: row.order_id,
  paymentTokenId: row.payment_token_id,
  provider: row.provider,
  providerPaymentId: row.provider_payment_id,
  refundedMinor: Number(row.refunded_minor),
  status: row.status,
  storeId: row.store_id,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

const mapOperation = (row: PaymentOperationRow): PaymentOperationRecord => ({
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

const mapWebhookEvent = (row: WebhookEventRow): ProviderWebhookEventRecord => ({
  createdAt: row.created_at,
  deliveryId: row.delivery_id,
  eventType: row.event_type,
  id: row.id,
  payload: row.payload,
  provider: row.provider
});
