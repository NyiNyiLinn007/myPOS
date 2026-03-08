import type { PaymentStatus } from '../domain/models';

import type { ApplicationContext } from './context';

export interface HandleWebhookInput {
  provider: string;
  headers: Record<string, string | string[] | undefined>;
  payload: string;
}

export interface HandleWebhookResult {
  accepted: true;
  duplicate: boolean;
  eventType: string;
  paymentId: string | null;
}

export class HandleWebhookUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: HandleWebhookInput): Promise<HandleWebhookResult> {
    const provider = this.context.providerFactory.resolve(input.provider);
    const event = await provider.parseWebhook({
      headers: input.headers,
      payload: input.payload
    });

    if (await this.context.repositories.payments.hasWebhookDelivery(provider.name, event.deliveryId)) {
      this.context.metrics.webhookCounter.inc({
        event_type: event.eventType,
        outcome: 'duplicate',
        provider: provider.name
      });

      return {
        accepted: true,
        duplicate: true,
        eventType: event.eventType,
        paymentId: null
      };
    }

    return this.context.database.withTransaction(async (client) => {
      await this.context.repositories.payments.recordWebhookDelivery(
        {
          deliveryId: event.deliveryId,
          eventType: event.eventType,
          payload: event.payload,
          provider: provider.name
        },
        client
      );

      if (event.eventType === 'ignored' || !event.providerPaymentId) {
        this.context.metrics.webhookCounter.inc({
          event_type: event.eventType,
          outcome: 'ignored',
          provider: provider.name
        });

        return {
          accepted: true,
          duplicate: false,
          eventType: event.eventType,
          paymentId: null
        };
      }

      const payment = await this.context.repositories.payments.findPaymentByProviderPaymentId(
        provider.name,
        event.providerPaymentId,
        client
      );

      if (!payment) {
        this.context.metrics.webhookCounter.inc({
          event_type: event.eventType,
          outcome: 'orphaned',
          provider: provider.name
        });

        return {
          accepted: true,
          duplicate: false,
          eventType: event.eventType,
          paymentId: null
        };
      }

      const nextSnapshot = resolveWebhookSnapshot(payment, event);

      await this.context.repositories.payments.appendPaymentOperation(
        {
          amountMinor: event.amountMinor ?? 0,
          failureCode: null,
          failureMessage: null,
          idempotencyKey: event.deliveryId,
          metadata: {
            deliveryId: event.deliveryId,
            eventType: event.eventType,
            payload: event.payload
          },
          operationType: event.eventType.startsWith('chargeback') ? 'chargeback' : 'webhook',
          paymentId: payment.id,
          providerOperationId: event.deliveryId,
          status: 'received'
        },
        client
      );

      await this.context.repositories.payments.updatePaymentSnapshot(
        {
          capturedMinor: nextSnapshot.capturedMinor,
          paymentId: payment.id,
          refundedMinor: nextSnapshot.refundedMinor,
          status: nextSnapshot.status
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: `payment.webhook.${event.eventType.replace('.', '_')}`,
          actorId: provider.name,
          actorType: 'system',
          aggregateId: payment.id,
          aggregateType: 'payment',
          ipAddress: null,
          payload: {
            deliveryId: event.deliveryId,
            eventType: event.eventType,
            providerPaymentId: event.providerPaymentId
          },
          tenantId: payment.tenantId,
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: payment.id,
          payload: {
            eventType: event.eventType,
            orderId: payment.orderId,
            paymentId: payment.id,
            provider: payment.provider,
            tenantId: payment.tenantId
          },
          topic: `payments.${event.eventType}`
        },
        client
      );

      this.context.metrics.webhookCounter.inc({
        event_type: event.eventType,
        outcome: 'processed',
        provider: provider.name
      });

      return {
        accepted: true,
        duplicate: false,
        eventType: event.eventType,
        paymentId: payment.id
      };
    });
  }
}

const resolveWebhookSnapshot = (
  payment: { authorizedMinor: number; capturedMinor: number; refundedMinor: number; status: PaymentStatus },
  event: {
    amountMinor: number | null;
    chargebackOutcome: 'won' | 'lost' | null;
    eventType: string;
    totalRefundedMinor: number | null;
  }
): { status: PaymentStatus; capturedMinor: number; refundedMinor: number } => {
  switch (event.eventType) {
    case 'payment.captured': {
      const capturedMinor = Math.max(payment.capturedMinor, event.amountMinor ?? payment.authorizedMinor);

      return {
        capturedMinor,
        refundedMinor: payment.refundedMinor,
        status: capturedMinor >= payment.authorizedMinor ? 'captured' : payment.status
      };
    }
    case 'payment.refunded': {
      const refundedMinor = Math.max(
        payment.refundedMinor,
        event.totalRefundedMinor ?? event.amountMinor ?? payment.refundedMinor
      );

      return {
        capturedMinor: payment.capturedMinor,
        refundedMinor,
        status: refundedMinor >= payment.capturedMinor ? 'refunded' : 'partially_refunded'
      };
    }
    case 'payment.voided':
      return {
        capturedMinor: payment.capturedMinor,
        refundedMinor: payment.refundedMinor,
        status: 'voided'
      };
    case 'chargeback.created':
      return {
        capturedMinor: payment.capturedMinor,
        refundedMinor: payment.refundedMinor,
        status: 'chargeback_pending'
      };
    case 'chargeback.closed':
      return {
        capturedMinor: payment.capturedMinor,
        refundedMinor: payment.refundedMinor,
        status: event.chargebackOutcome === 'won' ? 'chargeback_won' : 'chargeback_lost'
      };
    default:
      return {
        capturedMinor: payment.capturedMinor,
        refundedMinor: payment.refundedMinor,
        status: payment.status
      };
  }
};
