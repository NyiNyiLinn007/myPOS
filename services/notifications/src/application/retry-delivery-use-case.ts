import { notFound, conflict } from '../domain/errors';
import type {
  NotificationDeliveryRecord,
  NotificationsPrincipal
} from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface RetryDeliveryInput {
  deliveryId: string;
  principal: NotificationsPrincipal;
}

export class RetryDeliveryUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RetryDeliveryInput): Promise<NotificationDeliveryRecord> {
    const deliveryContext = await this.context.repositories.notifications.getDeliveryContext(
      input.principal.tenantId,
      input.deliveryId
    );

    if (!deliveryContext) {
      throw notFound('Notification delivery not found.');
    }

    if (!deliveryContext.subscription.active) {
      throw conflict('Inactive subscriptions cannot be retried.', 'subscription_inactive');
    }

    if (deliveryContext.delivery.status === 'delivered') {
      this.context.metrics.deliveryCounter.inc({
        event_type: deliveryContext.delivery.eventType,
        outcome: 'idempotent'
      });
      return deliveryContext.delivery;
    }

    const outcome = await this.context.dispatcher.deliver(
      deliveryContext.subscription,
      deliveryContext.receipt,
      deliveryContext.delivery
    );

    return this.context.database.withTransaction(async (client) => {
      const updated = await this.context.repositories.notifications.updateDelivery(
        {
          attemptCount: deliveryContext.delivery.attemptCount + 1,
          deliveredAt: outcome.deliveredAt,
          deliveryId: deliveryContext.delivery.id,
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
          deliveryContext.subscription.id,
          outcome.deliveredAt,
          client
        );
      }

      await this.context.repositories.auditLogs.append(
        {
          action: 'notifications.delivery.retried',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: updated.id,
          aggregateType: 'notification_delivery',
          ipAddress: null,
          payload: {
            attemptCount: updated.attemptCount,
            eventType: updated.eventType,
            status: updated.status
          },
          tenantId: deliveryContext.receipt.tenantId,
          userAgent: null
        },
        client
      );

      this.context.metrics.deliveryCounter.inc({
        event_type: updated.eventType,
        outcome: updated.status
      });

      return updated;
    });
  }
}
