import { badRequest, conflict } from '../domain/errors';
import {
  normalizeEventPattern,
  type NotificationsPrincipal,
  type NotificationSubscriptionRecord
} from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface RegisterSubscriptionInput {
  name: string;
  eventPatterns: string[];
  callbackUrl: string;
  signingSecret?: string | undefined;
  principal: NotificationsPrincipal;
}

const samePatterns = (left: string[], right: string[]): boolean => {
  const leftSorted = [...left].sort();
  const rightSorted = [...right].sort();
  return leftSorted.length === rightSorted.length && leftSorted.every((value, index) => value === rightSorted[index]);
};

export class RegisterSubscriptionUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RegisterSubscriptionInput): Promise<NotificationSubscriptionRecord> {
    if (input.eventPatterns.length === 0) {
      throw badRequest('At least one event pattern is required.', 'empty_event_patterns');
    }

    const eventPatterns = input.eventPatterns.map(normalizeEventPattern).filter(Boolean);

    if (eventPatterns.length === 0) {
      throw badRequest('At least one valid event pattern is required.', 'empty_event_patterns');
    }

    if (input.signingSecret && !this.context.secretCipher.isConfigured()) {
      throw badRequest(
        'Webhook secret encryption is not configured for this environment.',
        'signing_secret_unavailable'
      );
    }

    return this.context.database.withTransaction(async (client) => {
      const existing = await this.context.repositories.notifications.findSubscriptionByName(
        input.principal.tenantId,
        input.name,
        client
      );

      if (existing) {
        if (
          existing.callbackUrl === input.callbackUrl &&
          existing.active &&
          samePatterns(existing.eventPatterns, eventPatterns)
        ) {
          return existing;
        }

        throw conflict(
          'A subscription with this name already exists.',
          'subscription_name_conflict'
        );
      }

      const subscription = await this.context.repositories.notifications.createSubscription(
        {
          callbackUrl: input.callbackUrl,
          channel: 'webhook',
          createdBy: input.principal.sub,
          eventPatterns,
          name: input.name,
          signingSecretEncrypted: input.signingSecret
            ? this.context.secretCipher.encrypt(input.signingSecret)
            : null,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'notifications.subscription.created',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: subscription.id,
          aggregateType: 'notification_subscription',
          ipAddress: null,
          payload: {
            callbackUrl: subscription.callbackUrl,
            eventPatterns: subscription.eventPatterns,
            name: subscription.name
          },
          tenantId: subscription.tenantId,
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: subscription.id,
          payload: {
            name: subscription.name,
            subscriptionId: subscription.id,
            tenantId: subscription.tenantId
          },
          topic: 'notifications.subscription.created'
        },
        client
      );

      return subscription;
    });
  }
}
