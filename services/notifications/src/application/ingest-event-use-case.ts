import { hasMatchingEventPattern, type NotificationDeliveryRecord, type NotificationsPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface IngestEventInput {
  sourceService: string;
  eventId: string;
  eventType: string;
  subjectId?: string | undefined;
  payload: Record<string, unknown>;
  occurredAt?: Date | undefined;
  principal: NotificationsPrincipal;
}

export interface IngestEventResult {
  receiptId: string;
  duplicate: boolean;
  deliveryCount: number;
  deliveries: NotificationDeliveryRecord[];
}

export class IngestEventUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: IngestEventInput): Promise<IngestEventResult> {
    const prepared = await this.context.database.withTransaction(async (client) => {
      const existing = await this.context.repositories.notifications.findEventReceipt(
        input.principal.tenantId,
        input.sourceService,
        input.eventId,
        client
      );

      if (existing) {
        return {
          duplicate: true as const,
          receiptId: existing.id,
          dispatchTargets: [] as Array<{
            delivery: NotificationDeliveryRecord;
            subscriptionId: string;
          }>
        };
      }

      const receipt = await this.context.repositories.notifications.createEventReceipt(
        input.principal.tenantId,
        {
          eventId: input.eventId,
          eventType: input.eventType,
          occurredAt: input.occurredAt ?? new Date(),
          payload: input.payload,
          sourceService: input.sourceService,
          subjectId: input.subjectId ?? null
        },
        client
      );

      const subscriptions = (
        await this.context.repositories.notifications.listActiveSubscriptions(
          input.principal.tenantId,
          client
        )
      ).filter((subscription) => hasMatchingEventPattern(subscription.eventPatterns, input.eventType));

      const dispatchTargets: Array<{ delivery: NotificationDeliveryRecord; subscriptionId: string }> = [];

      for (const subscription of subscriptions) {
        const delivery = await this.context.repositories.notifications.createDelivery(
          {
            eventReceiptId: receipt.id,
            eventType: receipt.eventType,
            subscriptionId: subscription.id
          },
          client
        );
        dispatchTargets.push({
          delivery,
          subscriptionId: subscription.id
        });
      }

      await this.context.repositories.auditLogs.append(
        {
          action: 'notifications.event.received',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: receipt.id,
          aggregateType: 'notification_event_receipt',
          ipAddress: null,
          payload: {
            deliveryCount: dispatchTargets.length,
            eventId: receipt.eventId,
            eventType: receipt.eventType,
            sourceService: receipt.sourceService
          },
          tenantId: receipt.tenantId,
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: receipt.id,
          payload: {
            deliveryCount: dispatchTargets.length,
            receiptId: receipt.id,
            tenantId: receipt.tenantId
          },
          topic: 'notifications.event.received'
        },
        client
      );

      return {
        duplicate: false as const,
        dispatchTargets,
        receiptId: receipt.id
      };
    });

    if (prepared.duplicate) {
      this.context.metrics.eventCounter.inc({
        event_type: input.eventType,
        outcome: 'duplicate'
      });

      const deliveries = await this.context.repositories.notifications.listDeliveriesByReceiptId(
        input.principal.tenantId,
        prepared.receiptId
      );

      return {
        deliveries,
        deliveryCount: deliveries.length,
        duplicate: true,
        receiptId: prepared.receiptId
      };
    }

    for (const target of prepared.dispatchTargets) {
      const deliveryContext = await this.context.repositories.notifications.getDeliveryContext(
        input.principal.tenantId,
        target.delivery.id
      );

      if (!deliveryContext) {
        continue;
      }

      const outcome = await this.context.dispatcher.deliver(
        deliveryContext.subscription,
        deliveryContext.receipt,
        deliveryContext.delivery
      );

      await this.context.database.withTransaction(async (client) => {
        const updated = await this.context.repositories.notifications.updateDelivery(
          {
            attemptCount: target.delivery.attemptCount + 1,
            deliveredAt: outcome.deliveredAt,
            deliveryId: target.delivery.id,
            lastError: outcome.errorMessage,
            lastResponseStatusCode: outcome.responseStatusCode,
            nextAttemptAt: outcome.nextAttemptAt,
            status: outcome.status
          },
          client
        );

        await this.context.repositories.notifications.appendDeliveryAttempt(
          {
            attemptNumber: updated.attemptCount,
            deliveryId: updated.id,
            errorMessage: outcome.errorMessage,
            responseStatusCode: outcome.responseStatusCode
          },
          client
        );

        if (outcome.status === 'delivered' && outcome.deliveredAt) {
          await this.context.repositories.notifications.touchSubscriptionLastDelivery(
            target.subscriptionId,
            outcome.deliveredAt,
            client
          );
        }
      });

      this.context.metrics.deliveryCounter.inc({
        event_type: input.eventType,
        outcome: outcome.status
      });
    }

    this.context.metrics.eventCounter.inc({
      event_type: input.eventType,
      outcome: 'accepted'
    });

    const deliveries = await this.context.repositories.notifications.listDeliveriesByReceiptId(
      input.principal.tenantId,
      prepared.receiptId
    );

    return {
      deliveries,
      deliveryCount: deliveries.length,
      duplicate: false,
      receiptId: prepared.receiptId
    };
  }
}
