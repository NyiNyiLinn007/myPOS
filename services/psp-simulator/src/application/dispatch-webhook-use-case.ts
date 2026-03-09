import { randomUUID } from 'crypto';

import { notFound } from '../domain/errors';
import type { WebhookType } from '../domain/models';
import { buildWebhookSignatureHeader } from '../infra/webhook-signing';

import type { ApplicationContext } from './context';

export interface DispatchWebhookInput {
  providerPaymentId: string;
  webhookType: WebhookType;
  amountMinor?: number | undefined;
  totalRefundedMinor?: number | undefined;
  outcome?: 'won' | 'lost' | undefined;
  callbackUrl?: string | undefined;
  deliveryId?: string | undefined;
  actorId: string;
}

export interface DispatchWebhookResult {
  deliveryId: string;
  payload: Record<string, unknown>;
  headers: Record<string, string>;
  callbackStatusCode: number | null;
}

export class DispatchWebhookUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: DispatchWebhookInput): Promise<DispatchWebhookResult> {
    const payment = await this.context.repositories.simulator.getPaymentDetail(input.providerPaymentId);

    if (!payment) {
      throw notFound('Simulated payment not found.');
    }

    const deliveryId = input.deliveryId ?? `delivery_${randomUUID()}`;
    const payload = {
      ...(input.amountMinor !== undefined ? { amountMinor: input.amountMinor } : {}),
      ...(input.outcome ? { outcome: input.outcome } : {}),
      ...(input.totalRefundedMinor !== undefined
        ? { totalRefundedMinor: input.totalRefundedMinor }
        : {}),
      deliveryId,
      providerPaymentId: payment.providerPaymentId,
      type: input.webhookType
    };
    const body = JSON.stringify(payload);
    const signature = buildWebhookSignatureHeader(this.context.config.simulatorWebhookSecret, body);
    let callbackStatusCode: number | null = null;
    let deliveryStatus: 'queued' | 'delivered' | 'failed' = input.callbackUrl ? 'failed' : 'queued';

    if (input.callbackUrl) {
      const response = await fetch(input.callbackUrl, {
        body,
        headers: {
          'content-type': 'application/json',
          'x-simulator-signature': signature
        },
        method: 'POST',
        signal: AbortSignal.timeout(this.context.config.outboundTimeoutMs)
      });

      callbackStatusCode = response.status;
      deliveryStatus = response.ok ? 'delivered' : 'failed';
    }

    await this.context.database.withTransaction(async (client) => {
      await this.context.repositories.simulator.createWebhookDelivery(
        {
          callbackUrl: input.callbackUrl ?? null,
          deliveryId,
          deliveryStatus,
          headers: {
            'content-type': 'application/json',
            'x-simulator-signature': signature
          },
          payload,
          providerPaymentId: payment.providerPaymentId,
          responseStatusCode: callbackStatusCode,
          webhookType: input.webhookType
        },
        client
      );

      await this.context.repositories.simulator.appendOperation(
        {
          amountMinor: input.amountMinor ?? 0,
          failureCode: deliveryStatus === 'failed' ? 'webhook_delivery_failed' : null,
          failureMessage: deliveryStatus === 'failed' ? 'Simulator callback delivery failed.' : null,
          idempotencyKey: deliveryId,
          metadata: {
            callbackStatusCode,
            callbackUrl: input.callbackUrl ?? null,
            webhookType: input.webhookType
          },
          operationType: 'webhook_dispatch',
          paymentId: payment.id,
          providerOperationId: deliveryId,
          status: deliveryStatus === 'failed' ? 'failed' : 'delivered'
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'psp.webhook_dispatched',
          actorId: input.actorId,
          actorType: 'service',
          aggregateId: payment.id,
          aggregateType: 'simulated_payment',
          ipAddress: null,
          payload: {
            callbackUrl: input.callbackUrl ?? null,
            deliveryId,
            webhookType: input.webhookType
          },
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: deliveryId,
          payload: {
            callbackUrl: input.callbackUrl ?? null,
            deliveryId,
            providerPaymentId: payment.providerPaymentId,
            webhookType: input.webhookType
          },
          topic: 'psp-simulator.webhook.dispatched'
        },
        client
      );
    });

    this.context.metrics.webhookDispatchCounter.inc({
      outcome: deliveryStatus,
      webhook_type: input.webhookType
    });

    return {
      callbackStatusCode,
      deliveryId,
      headers: {
        'content-type': 'application/json',
        'x-simulator-signature': signature
      },
      payload
    };
  }
}
