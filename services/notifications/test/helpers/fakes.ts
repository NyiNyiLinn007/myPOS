import { randomUUID } from 'crypto';

import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../src/application/context';
import type {
  AuditLogInput,
  NotificationDeliveryAttemptRecord,
  NotificationDeliveryRecord,
  NotificationDispatchResult,
  NotificationEventInput,
  NotificationEventReceiptRecord,
  NotificationSubscriptionInternalRecord,
  NotificationSubscriptionRecord
} from '../../src/domain/models';
import { PgDatabase } from '../../src/infra/database';
import { NotificationsMetrics } from '../../src/infra/metrics';
import { SecretCipher } from '../../src/infra/secret-cipher';
import { TokenVerifier } from '../../src/infra/token-verifier';
import type {
  AuditLogRepository,
  CreateDeliveryAttemptInput,
  CreateDeliveryInput,
  CreateSubscriptionInput,
  NotificationDeliveryContext,
  NotificationsRepository,
  OutboxRepository,
  UpdateDeliveryInput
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

export class InMemoryNotificationsRepository implements NotificationsRepository {
  public readonly subscriptions = new Map<string, NotificationSubscriptionInternalRecord>();
  public readonly receipts = new Map<string, NotificationEventReceiptRecord>();
  public readonly deliveries = new Map<string, NotificationDeliveryRecord>();
  public readonly attempts = new Map<string, NotificationDeliveryAttemptRecord[]>();

  public async findSubscriptionByName(
    tenantId: string,
    name: string
  ): Promise<NotificationSubscriptionInternalRecord | null> {
    const match = [...this.subscriptions.values()].find(
      (subscription) => subscription.tenantId === tenantId && subscription.name === name
    );

    return match ? cloneInternalSubscription(match) : null;
  }

  public async createSubscription(
    input: CreateSubscriptionInput
  ): Promise<NotificationSubscriptionInternalRecord> {
    const createdAt = new Date();
    const subscription: NotificationSubscriptionInternalRecord = {
      active: true,
      callbackUrl: input.callbackUrl,
      channel: input.channel,
      createdAt,
      createdBy: input.createdBy,
      eventPatterns: [...input.eventPatterns],
      id: randomUUID(),
      lastDeliveryAt: null,
      name: input.name,
      signingSecretEncrypted: input.signingSecretEncrypted,
      tenantId: input.tenantId,
      updatedAt: createdAt
    };

    this.subscriptions.set(subscription.id, cloneInternalSubscription(subscription));
    return cloneInternalSubscription(subscription);
  }

  public async listSubscriptions(tenantId: string): Promise<NotificationSubscriptionRecord[]> {
    return [...this.subscriptions.values()]
      .filter((subscription) => subscription.tenantId === tenantId)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())
      .map(cloneSubscription);
  }

  public async getSubscriptionById(
    tenantId: string,
    subscriptionId: string
  ): Promise<NotificationSubscriptionRecord | null> {
    const subscription = this.subscriptions.get(subscriptionId);
    return subscription && subscription.tenantId === tenantId
      ? cloneSubscription(subscription)
      : null;
  }

  public async listActiveSubscriptions(
    tenantId: string
  ): Promise<NotificationSubscriptionInternalRecord[]> {
    return [...this.subscriptions.values()]
      .filter((subscription) => subscription.tenantId === tenantId && subscription.active)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())
      .map(cloneInternalSubscription);
  }

  public async findEventReceipt(
    tenantId: string,
    sourceService: string,
    eventId: string
  ): Promise<NotificationEventReceiptRecord | null> {
    const receipt = [...this.receipts.values()].find(
      (candidate) =>
        candidate.tenantId === tenantId &&
        candidate.sourceService === sourceService &&
        candidate.eventId === eventId
    );

    return receipt ? cloneReceipt(receipt) : null;
  }

  public async createEventReceipt(
    tenantId: string,
    input: NotificationEventInput
  ): Promise<NotificationEventReceiptRecord> {
    const receipt: NotificationEventReceiptRecord = {
      createdAt: new Date(),
      eventId: input.eventId,
      eventType: input.eventType,
      id: randomUUID(),
      occurredAt: new Date(input.occurredAt),
      payload: structuredClone(input.payload),
      sourceService: input.sourceService,
      subjectId: input.subjectId,
      tenantId
    };

    this.receipts.set(receipt.id, cloneReceipt(receipt));
    return cloneReceipt(receipt);
  }

  public async getEventReceiptById(
    tenantId: string,
    receiptId: string
  ): Promise<NotificationEventReceiptRecord | null> {
    const receipt = this.receipts.get(receiptId);
    return receipt && receipt.tenantId === tenantId ? cloneReceipt(receipt) : null;
  }

  public async createDelivery(input: CreateDeliveryInput): Promise<NotificationDeliveryRecord> {
    const createdAt = new Date();
    const delivery: NotificationDeliveryRecord = {
      attemptCount: 0,
      createdAt,
      deliveredAt: null,
      eventReceiptId: input.eventReceiptId,
      eventType: input.eventType,
      id: randomUUID(),
      lastError: null,
      lastResponseStatusCode: null,
      nextAttemptAt: null,
      status: 'queued',
      subscriptionId: input.subscriptionId,
      updatedAt: createdAt
    };

    this.deliveries.set(delivery.id, cloneDelivery(delivery));
    return cloneDelivery(delivery);
  }

  public async listDeliveriesByReceiptId(
    tenantId: string,
    receiptId: string
  ): Promise<NotificationDeliveryRecord[]> {
    const receipt = this.receipts.get(receiptId);

    if (!receipt || receipt.tenantId !== tenantId) {
      return [];
    }

    return [...this.deliveries.values()]
      .filter((delivery) => delivery.eventReceiptId === receiptId)
      .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())
      .map(cloneDelivery);
  }

  public async getDeliveryContext(
    tenantId: string,
    deliveryId: string
  ): Promise<NotificationDeliveryContext | null> {
    const delivery = this.deliveries.get(deliveryId);

    if (!delivery) {
      return null;
    }

    const receipt = this.receipts.get(delivery.eventReceiptId);
    const subscription = this.subscriptions.get(delivery.subscriptionId);

    if (!receipt || !subscription || receipt.tenantId !== tenantId || subscription.tenantId !== tenantId) {
      return null;
    }

    return {
      delivery: cloneDelivery(delivery),
      receipt: cloneReceipt(receipt),
      subscription: cloneInternalSubscription(subscription)
    };
  }

  public async updateDelivery(input: UpdateDeliveryInput): Promise<NotificationDeliveryRecord> {
    const delivery = this.deliveries.get(input.deliveryId);

    if (!delivery) {
      throw new Error('Delivery not found.');
    }

    delivery.attemptCount = input.attemptCount;
    delivery.deliveredAt = cloneNullableDate(input.deliveredAt);
    delivery.lastError = input.lastError;
    delivery.lastResponseStatusCode = input.lastResponseStatusCode;
    delivery.nextAttemptAt = cloneNullableDate(input.nextAttemptAt);
    delivery.status = input.status;
    delivery.updatedAt = new Date();

    this.deliveries.set(delivery.id, cloneDelivery(delivery));
    return cloneDelivery(delivery);
  }

  public async appendDeliveryAttempt(
    input: CreateDeliveryAttemptInput
  ): Promise<NotificationDeliveryAttemptRecord> {
    const attempt: NotificationDeliveryAttemptRecord = {
      attemptNumber: input.attemptNumber,
      createdAt: new Date(),
      deliveryId: input.deliveryId,
      errorMessage: input.errorMessage,
      id: randomUUID(),
      responseStatusCode: input.responseStatusCode
    };

    const current = this.attempts.get(input.deliveryId) ?? [];
    this.attempts.set(input.deliveryId, [...current, cloneAttempt(attempt)]);
    return cloneAttempt(attempt);
  }

  public async touchSubscriptionLastDelivery(
    subscriptionId: string,
    deliveredAt: Date
  ): Promise<void> {
    const subscription = this.subscriptions.get(subscriptionId);

    if (!subscription) {
      throw new Error('Subscription not found.');
    }

    subscription.lastDeliveryAt = new Date(deliveredAt);
    subscription.updatedAt = new Date();
    this.subscriptions.set(subscription.id, cloneInternalSubscription(subscription));
  }
}

export class InMemoryAuditLogRepository implements AuditLogRepository {
  public readonly items: AuditLogInput[] = [];

  public async append(input: AuditLogInput): Promise<void> {
    this.items.push(structuredClone(input));
  }
}

export class InMemoryOutboxRepository implements OutboxRepository {
  public readonly items: Array<{ topic: string; eventKey: string; payload: Record<string, unknown> }> = [];

  public async enqueue(input: { topic: string; eventKey: string; payload: Record<string, unknown> }): Promise<void> {
    this.items.push(structuredClone(input));
  }
}

export class FakeNotificationDispatcher {
  public readonly calls: Array<{
    delivery: NotificationDeliveryRecord;
    receipt: NotificationEventReceiptRecord;
    subscription: NotificationSubscriptionInternalRecord;
  }> = [];

  public readonly results: NotificationDispatchResult[] = [];

  public async deliver(
    subscription: NotificationSubscriptionInternalRecord,
    receipt: NotificationEventReceiptRecord,
    delivery: NotificationDeliveryRecord
  ): Promise<NotificationDispatchResult> {
    this.calls.push({
      delivery: cloneDelivery(delivery),
      receipt: cloneReceipt(receipt),
      subscription: cloneInternalSubscription(subscription)
    });

    const next = this.results.shift() ?? {
      deliveredAt: new Date(),
      errorMessage: null,
      nextAttemptAt: null,
      responseStatusCode: 200,
      status: 'delivered' as const
    };

    return cloneDispatchResult(next);
  }
}

export interface NotificationsUnitTestContext {
  context: ApplicationContext;
  notifications: InMemoryNotificationsRepository;
  auditLogs: InMemoryAuditLogRepository;
  outbox: InMemoryOutboxRepository;
  dispatcher: FakeNotificationDispatcher;
}

export const createUnitTestContext = (
  overrides: Partial<ReturnType<typeof createTestConfig>> = {}
): NotificationsUnitTestContext => {
  const config = createTestConfig(overrides);
  const notifications = new InMemoryNotificationsRepository();
  const auditLogs = new InMemoryAuditLogRepository();
  const outbox = new InMemoryOutboxRepository();
  const dispatcher = new FakeNotificationDispatcher();
  const secretCipher = new SecretCipher(config.notificationsEncryptionKeyBase64);

  return {
    auditLogs,
    context: {
      config,
      database: new FakeDatabase() as unknown as PgDatabase,
      dispatcher: dispatcher as unknown as ApplicationContext['dispatcher'],
      metrics: new NotificationsMetrics(),
      repositories: {
        auditLogs,
        notifications,
        outbox
      },
      secretCipher,
      tokenVerifier: new TokenVerifier(config)
    },
    dispatcher,
    notifications,
    outbox
  };
};

const cloneSubscription = (
  value: NotificationSubscriptionRecord
): NotificationSubscriptionRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt),
  lastDeliveryAt: cloneNullableDate(value.lastDeliveryAt),
  updatedAt: new Date(value.updatedAt)
});

const cloneInternalSubscription = (
  value: NotificationSubscriptionInternalRecord
): NotificationSubscriptionInternalRecord => ({
  ...cloneSubscription(value),
  signingSecretEncrypted: value.signingSecretEncrypted
});

const cloneReceipt = (value: NotificationEventReceiptRecord): NotificationEventReceiptRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt),
  occurredAt: new Date(value.occurredAt)
});

const cloneDelivery = (value: NotificationDeliveryRecord): NotificationDeliveryRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt),
  deliveredAt: cloneNullableDate(value.deliveredAt),
  nextAttemptAt: cloneNullableDate(value.nextAttemptAt),
  updatedAt: new Date(value.updatedAt)
});

const cloneAttempt = (
  value: NotificationDeliveryAttemptRecord
): NotificationDeliveryAttemptRecord => ({
  ...structuredClone(value),
  createdAt: new Date(value.createdAt)
});

const cloneDispatchResult = (
  value: NotificationDispatchResult
): NotificationDispatchResult => ({
  deliveredAt: cloneNullableDate(value.deliveredAt),
  errorMessage: value.errorMessage,
  nextAttemptAt: cloneNullableDate(value.nextAttemptAt),
  responseStatusCode: value.responseStatusCode,
  status: value.status
});

const cloneNullableDate = (value: Date | null): Date | null => (value ? new Date(value) : null);
