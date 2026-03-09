import type { PoolClient } from 'pg';

import type {
  AuditLogInput,
  NotificationDeliveryAttemptRecord,
  NotificationDeliveryRecord,
  NotificationEventInput,
  NotificationEventReceiptRecord,
  NotificationSubscriptionInternalRecord,
  NotificationSubscriptionRecord,
  OutboxEventInput
} from '../../domain/models';

export interface CreateSubscriptionInput {
  tenantId: string;
  name: string;
  channel: 'webhook';
  eventPatterns: string[];
  callbackUrl: string;
  signingSecretEncrypted: string | null;
  createdBy: string;
}

export interface CreateDeliveryInput {
  eventReceiptId: string;
  subscriptionId: string;
  eventType: string;
}

export interface UpdateDeliveryInput {
  deliveryId: string;
  status: NotificationDeliveryRecord['status'];
  attemptCount: number;
  lastResponseStatusCode: number | null;
  lastError: string | null;
  nextAttemptAt: Date | null;
  deliveredAt: Date | null;
}

export interface CreateDeliveryAttemptInput {
  deliveryId: string;
  attemptNumber: number;
  responseStatusCode: number | null;
  errorMessage: string | null;
}

export interface NotificationDeliveryContext {
  delivery: NotificationDeliveryRecord;
  receipt: NotificationEventReceiptRecord;
  subscription: NotificationSubscriptionInternalRecord;
}

export interface NotificationsRepository {
  findSubscriptionByName(
    tenantId: string,
    name: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionInternalRecord | null>;
  createSubscription(
    input: CreateSubscriptionInput,
    client: PoolClient
  ): Promise<NotificationSubscriptionInternalRecord>;
  listSubscriptions(
    tenantId: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionRecord[]>;
  getSubscriptionById(
    tenantId: string,
    subscriptionId: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionRecord | null>;
  listActiveSubscriptions(
    tenantId: string,
    client?: PoolClient
  ): Promise<NotificationSubscriptionInternalRecord[]>;
  findEventReceipt(
    tenantId: string,
    sourceService: string,
    eventId: string,
    client?: PoolClient
  ): Promise<NotificationEventReceiptRecord | null>;
  createEventReceipt(
    tenantId: string,
    input: NotificationEventInput,
    client: PoolClient
  ): Promise<NotificationEventReceiptRecord>;
  getEventReceiptById(
    tenantId: string,
    receiptId: string,
    client?: PoolClient
  ): Promise<NotificationEventReceiptRecord | null>;
  createDelivery(input: CreateDeliveryInput, client: PoolClient): Promise<NotificationDeliveryRecord>;
  listDeliveriesByReceiptId(
    tenantId: string,
    receiptId: string,
    client?: PoolClient
  ): Promise<NotificationDeliveryRecord[]>;
  getDeliveryContext(
    tenantId: string,
    deliveryId: string,
    client?: PoolClient
  ): Promise<NotificationDeliveryContext | null>;
  updateDelivery(input: UpdateDeliveryInput, client: PoolClient): Promise<NotificationDeliveryRecord>;
  appendDeliveryAttempt(
    input: CreateDeliveryAttemptInput,
    client: PoolClient
  ): Promise<NotificationDeliveryAttemptRecord>;
  touchSubscriptionLastDelivery(
    subscriptionId: string,
    deliveredAt: Date,
    client: PoolClient
  ): Promise<void>;
}

export interface AuditLogRepository {
  append(input: AuditLogInput, client?: PoolClient): Promise<void>;
}

export interface OutboxRepository {
  enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void>;
}
