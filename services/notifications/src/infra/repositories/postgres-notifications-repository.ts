import type { PoolClient } from 'pg';

import type {
  NotificationDeliveryAttemptRecord,
  NotificationDeliveryRecord,
  NotificationEventReceiptRecord,
  NotificationSubscriptionInternalRecord,
  NotificationSubscriptionRecord
} from '../../domain/models';
import type { PgDatabase } from '../database';

import type {
  CreateDeliveryAttemptInput,
  CreateDeliveryInput,
  CreateSubscriptionInput,
  NotificationDeliveryContext,
  NotificationsRepository,
  UpdateDeliveryInput
} from './contracts';

type SubscriptionRow = {
  id: string;
  tenant_id: string;
  name: string;
  channel: 'webhook';
  event_patterns: string[];
  callback_url: string;
  signing_secret_encrypted: string | null;
  active: boolean;
  created_by: string;
  last_delivery_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type EventReceiptRow = {
  id: string;
  tenant_id: string;
  source_service: string;
  event_id: string;
  event_type: string;
  subject_id: string | null;
  payload: Record<string, unknown>;
  occurred_at: Date;
  created_at: Date;
};

type DeliveryRow = {
  id: string;
  event_receipt_id: string;
  subscription_id: string;
  event_type: string;
  status: NotificationDeliveryRecord['status'];
  attempt_count: number;
  last_response_status_code: number | null;
  last_error: string | null;
  next_attempt_at: Date | null;
  delivered_at: Date | null;
  created_at: Date;
  updated_at: Date;
};

type DeliveryAttemptRow = {
  id: string;
  delivery_id: string;
  attempt_number: number;
  response_status_code: number | null;
  error_message: string | null;
  created_at: Date;
};

type DeliveryContextRow = DeliveryRow &
  EventReceiptRow &
  Omit<SubscriptionRow, 'id' | 'created_at' | 'updated_at'> & {
    delivery_id: string;
    delivery_created_at: Date;
    delivery_updated_at: Date;
    receipt_id: string;
    receipt_created_at: Date;
    receipt_event_type: string;
    subscription_created_at: Date;
    subscription_updated_at: Date;
    subscription_id_ref: string;
  };

export class PostgresNotificationsRepository implements NotificationsRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async findSubscriptionByName(
    tenantId: string,
    name: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionInternalRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SubscriptionRow>(
      `
        SELECT *
        FROM notification_subscriptions
        WHERE tenant_id = $1 AND name = $2
      `,
      [tenantId, name]
    );

    return result.rows[0] ? mapInternalSubscription(result.rows[0]) : null;
  }

  public async createSubscription(
    input: CreateSubscriptionInput,
    client: PoolClient
  ): Promise<NotificationSubscriptionInternalRecord> {
    const result = await client.query<SubscriptionRow>(
      `
        INSERT INTO notification_subscriptions (
          tenant_id,
          name,
          channel,
          event_patterns,
          callback_url,
          signing_secret_encrypted,
          created_by
        )
        VALUES ($1, $2, $3, $4::JSONB, $5, $6, $7)
        RETURNING *
      `,
      [
        input.tenantId,
        input.name,
        input.channel,
        JSON.stringify(input.eventPatterns),
        input.callbackUrl,
        input.signingSecretEncrypted,
        input.createdBy
      ]
    );

    return mapInternalSubscription(result.rows[0]!);
  }

  public async listSubscriptions(
    tenantId: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionRecord[]> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SubscriptionRow>(
      `
        SELECT *
        FROM notification_subscriptions
        WHERE tenant_id = $1
        ORDER BY created_at ASC
      `,
      [tenantId]
    );

    return result.rows.map(mapSubscription);
  }

  public async getSubscriptionById(
    tenantId: string,
    subscriptionId: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SubscriptionRow>(
      `
        SELECT *
        FROM notification_subscriptions
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, subscriptionId]
    );

    return result.rows[0] ? mapSubscription(result.rows[0]) : null;
  }

  public async listActiveSubscriptions(
    tenantId: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionInternalRecord[]> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<SubscriptionRow>(
      `
        SELECT *
        FROM notification_subscriptions
        WHERE tenant_id = $1 AND active = TRUE
        ORDER BY created_at ASC
      `,
      [tenantId]
    );

    return result.rows.map(mapInternalSubscription);
  }

  public async findEventReceipt(
    tenantId: string,
    sourceService: string,
    eventId: string,
    client?: PoolClient
  ): Promise<NotificationEventReceiptRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<EventReceiptRow>(
      `
        SELECT *
        FROM notification_event_receipts
        WHERE tenant_id = $1 AND source_service = $2 AND event_id = $3
      `,
      [tenantId, sourceService, eventId]
    );

    return result.rows[0] ? mapEventReceipt(result.rows[0]) : null;
  }

  public async createEventReceipt(
    tenantId: string,
    input: {
      sourceService: string;
      eventId: string;
      eventType: string;
      subjectId: string | null;
      occurredAt: Date;
      payload: Record<string, unknown>;
    },
    client: PoolClient
  ): Promise<NotificationEventReceiptRecord> {
    const result = await client.query<EventReceiptRow>(
      `
        INSERT INTO notification_event_receipts (
          tenant_id,
          source_service,
          event_id,
          event_type,
          subject_id,
          payload,
          occurred_at
        )
        VALUES ($1, $2, $3, $4, $5, $6::JSONB, $7)
        RETURNING *
      `,
      [
        tenantId,
        input.sourceService,
        input.eventId,
        input.eventType,
        input.subjectId,
        JSON.stringify(input.payload),
        input.occurredAt
      ]
    );

    return mapEventReceipt(result.rows[0]!);
  }

  public async getEventReceiptById(
    tenantId: string,
    receiptId: string,
    client?: PoolClient
  ): Promise<NotificationEventReceiptRecord | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<EventReceiptRow>(
      `
        SELECT *
        FROM notification_event_receipts
        WHERE tenant_id = $1 AND id = $2
      `,
      [tenantId, receiptId]
    );

    return result.rows[0] ? mapEventReceipt(result.rows[0]) : null;
  }

  public async createDelivery(
    input: CreateDeliveryInput,
    client: PoolClient
  ): Promise<NotificationDeliveryRecord> {
    const result = await client.query<DeliveryRow>(
      `
        INSERT INTO notification_deliveries (
          event_receipt_id,
          subscription_id,
          event_type,
          status,
          attempt_count
        )
        VALUES ($1, $2, $3, 'queued', 0)
        RETURNING *
      `,
      [input.eventReceiptId, input.subscriptionId, input.eventType]
    );

    return mapDelivery(result.rows[0]!);
  }

  public async listDeliveriesByReceiptId(
    tenantId: string,
    receiptId: string,
    client?: PoolClient
  ): Promise<NotificationDeliveryRecord[]> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<DeliveryRow>(
      `
        SELECT d.*
        FROM notification_deliveries d
        INNER JOIN notification_event_receipts r
          ON r.id = d.event_receipt_id
        WHERE r.tenant_id = $1 AND d.event_receipt_id = $2
        ORDER BY d.created_at ASC
      `,
      [tenantId, receiptId]
    );

    return result.rows.map(mapDelivery);
  }

  public async getDeliveryContext(
    tenantId: string,
    deliveryId: string,
    client?: PoolClient
  ): Promise<NotificationDeliveryContext | null> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<DeliveryContextRow>(
      `
        SELECT
          d.id AS delivery_id,
          d.event_receipt_id,
          d.subscription_id AS subscription_id_ref,
          d.event_type,
          d.status,
          d.attempt_count,
          d.last_response_status_code,
          d.last_error,
          d.next_attempt_at,
          d.delivered_at,
          d.created_at AS delivery_created_at,
          d.updated_at AS delivery_updated_at,
          r.id AS receipt_id,
          r.tenant_id,
          r.source_service,
          r.event_id,
          r.event_type AS receipt_event_type,
          r.subject_id,
          r.payload,
          r.occurred_at,
          r.created_at AS receipt_created_at,
          s.id,
          s.name,
          s.channel,
          s.event_patterns,
          s.callback_url,
          s.signing_secret_encrypted,
          s.active,
          s.created_by,
          s.last_delivery_at,
          s.created_at AS subscription_created_at,
          s.updated_at AS subscription_updated_at
        FROM notification_deliveries d
        INNER JOIN notification_event_receipts r
          ON r.id = d.event_receipt_id
        INNER JOIN notification_subscriptions s
          ON s.id = d.subscription_id
        WHERE r.tenant_id = $1 AND d.id = $2
      `,
      [tenantId, deliveryId]
    );

    const row = result.rows[0];

    if (!row) {
      return null;
    }

    return {
      delivery: {
        attemptCount: row.attempt_count,
        createdAt: row.delivery_created_at,
        deliveredAt: row.delivered_at,
        eventReceiptId: row.event_receipt_id,
        eventType: row.event_type,
        id: row.delivery_id,
        lastError: row.last_error,
        lastResponseStatusCode: row.last_response_status_code,
        nextAttemptAt: row.next_attempt_at,
        status: row.status,
        subscriptionId: row.subscription_id_ref,
        updatedAt: row.delivery_updated_at
      },
      receipt: {
        createdAt: row.receipt_created_at,
        eventId: row.event_id,
        eventType: row.receipt_event_type,
        id: row.receipt_id,
        occurredAt: row.occurred_at,
        payload: row.payload,
        sourceService: row.source_service,
        subjectId: row.subject_id,
        tenantId: row.tenant_id
      },
      subscription: {
        active: row.active,
        callbackUrl: row.callback_url,
        channel: row.channel,
        createdAt: row.subscription_created_at,
        createdBy: row.created_by,
        eventPatterns: row.event_patterns,
        id: row.id,
        lastDeliveryAt: row.last_delivery_at,
        name: row.name,
        signingSecretEncrypted: row.signing_secret_encrypted,
        tenantId: row.tenant_id,
        updatedAt: row.subscription_updated_at
      }
    };
  }

  public async updateDelivery(
    input: UpdateDeliveryInput,
    client: PoolClient
  ): Promise<NotificationDeliveryRecord> {
    const result = await client.query<DeliveryRow>(
      `
        UPDATE notification_deliveries
        SET
          status = $1,
          attempt_count = $2,
          last_response_status_code = $3,
          last_error = $4,
          next_attempt_at = $5,
          delivered_at = $6
        WHERE id = $7
        RETURNING *
      `,
      [
        input.status,
        input.attemptCount,
        input.lastResponseStatusCode,
        input.lastError,
        input.nextAttemptAt,
        input.deliveredAt,
        input.deliveryId
      ]
    );

    return mapDelivery(result.rows[0]!);
  }

  public async appendDeliveryAttempt(
    input: CreateDeliveryAttemptInput,
    client: PoolClient
  ): Promise<NotificationDeliveryAttemptRecord> {
    const result = await client.query<DeliveryAttemptRow>(
      `
        INSERT INTO notification_delivery_attempts (
          delivery_id,
          attempt_number,
          response_status_code,
          error_message
        )
        VALUES ($1, $2, $3, $4)
        RETURNING *
      `,
      [
        input.deliveryId,
        input.attemptNumber,
        input.responseStatusCode,
        input.errorMessage
      ]
    );

    return mapAttempt(result.rows[0]!);
  }

  public async touchSubscriptionLastDelivery(
    subscriptionId: string,
    deliveredAt: Date,
    client: PoolClient
  ): Promise<void> {
    await client.query(
      `
        UPDATE notification_subscriptions
        SET last_delivery_at = $1
        WHERE id = $2
      `,
      [deliveredAt, subscriptionId]
    );
  }
}

const mapSubscription = (row: SubscriptionRow): NotificationSubscriptionRecord => ({
  active: row.active,
  callbackUrl: row.callback_url,
  channel: row.channel,
  createdAt: row.created_at,
  createdBy: row.created_by,
  eventPatterns: row.event_patterns,
  id: row.id,
  lastDeliveryAt: row.last_delivery_at,
  name: row.name,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

const mapInternalSubscription = (
  row: SubscriptionRow
): NotificationSubscriptionInternalRecord => ({
  ...mapSubscription(row),
  signingSecretEncrypted: row.signing_secret_encrypted
});

const mapEventReceipt = (row: EventReceiptRow): NotificationEventReceiptRecord => ({
  createdAt: row.created_at,
  eventId: row.event_id,
  eventType: row.event_type,
  id: row.id,
  occurredAt: row.occurred_at,
  payload: row.payload,
  sourceService: row.source_service,
  subjectId: row.subject_id,
  tenantId: row.tenant_id
});

const mapDelivery = (row: DeliveryRow): NotificationDeliveryRecord => ({
  attemptCount: row.attempt_count,
  createdAt: row.created_at,
  deliveredAt: row.delivered_at,
  eventReceiptId: row.event_receipt_id,
  eventType: row.event_type,
  id: row.id,
  lastError: row.last_error,
  lastResponseStatusCode: row.last_response_status_code,
  nextAttemptAt: row.next_attempt_at,
  status: row.status,
  subscriptionId: row.subscription_id,
  updatedAt: row.updated_at
});

const mapAttempt = (row: DeliveryAttemptRow): NotificationDeliveryAttemptRecord => ({
  attemptNumber: row.attempt_number,
  createdAt: row.created_at,
  deliveryId: row.delivery_id,
  errorMessage: row.error_message,
  id: row.id,
  responseStatusCode: row.response_status_code
});
