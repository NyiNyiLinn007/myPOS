import type {
  NotificationDeliveryRecord,
  NotificationDispatchResult,
  NotificationEventReceiptRecord,
  NotificationSubscriptionInternalRecord
} from '../domain/models';
import type { AppConfig } from '../config/env';

import { SecretCipher } from './secret-cipher';
import { buildWebhookSignatureHeader } from './webhook-signing';

export class NotificationDispatcher {
  public constructor(
    private readonly config: Pick<AppConfig, 'deliveryRetryDelayMs' | 'deliveryTimeoutMs'>,
    private readonly secretCipher: SecretCipher
  ) {}

  public async deliver(
    subscription: NotificationSubscriptionInternalRecord,
    receipt: NotificationEventReceiptRecord,
    delivery: NotificationDeliveryRecord
  ): Promise<NotificationDispatchResult> {
    const payload = {
      deliveryId: delivery.id,
      eventId: receipt.eventId,
      eventType: receipt.eventType,
      occurredAt: receipt.occurredAt.toISOString(),
      payload: receipt.payload,
      sourceService: receipt.sourceService,
      subjectId: receipt.subjectId
    };
    const body = JSON.stringify(payload);
    const headers: Record<string, string> = {
      'content-type': 'application/json',
      'x-notifications-delivery-id': delivery.id,
      'x-notifications-event-type': receipt.eventType,
      'x-notifications-source-service': receipt.sourceService
    };

    if (subscription.signingSecretEncrypted) {
      const secret = this.secretCipher.decrypt(subscription.signingSecretEncrypted);
      headers['x-notifications-signature'] = buildWebhookSignatureHeader(secret, body);
    }

    try {
      const response = await fetch(subscription.callbackUrl, {
        body,
        headers,
        method: 'POST',
        signal: AbortSignal.timeout(this.config.deliveryTimeoutMs)
      });

      if (response.ok) {
        return {
          deliveredAt: new Date(),
          errorMessage: null,
          nextAttemptAt: null,
          responseStatusCode: response.status,
          status: 'delivered'
        };
      }

      return {
        deliveredAt: null,
        errorMessage: `Notification endpoint responded with HTTP ${response.status}.`,
        nextAttemptAt: new Date(Date.now() + this.config.deliveryRetryDelayMs),
        responseStatusCode: response.status,
        status: 'failed'
      };
    } catch (error) {
      return {
        deliveredAt: null,
        errorMessage: error instanceof Error ? error.message : 'Notification delivery failed.',
        nextAttemptAt: new Date(Date.now() + this.config.deliveryRetryDelayMs),
        responseStatusCode: null,
        status: 'failed'
      };
    }
  }
}
