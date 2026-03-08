import { conflict, notFound } from '../domain/errors';
import { capturedAmount, refundedAmount, type OrderDetail, type OrdersPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface RefundPaymentInput {
  principal: OrdersPrincipal;
  orderId: string;
  provider: string;
  providerPaymentId: string;
  idempotencyKey: string;
  amountMinor: number;
  reason?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export class RefundPaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RefundPaymentInput): Promise<OrderDetail> {
    return this.context.database.withTransaction(async (client) => {
      const existingAttempt = await this.context.repositories.orders.findPaymentAttemptByIdempotency(
        input.orderId,
        input.idempotencyKey,
        client
      );

      if (existingAttempt) {
        const existingOrder = await this.context.repositories.orders.getOrderDetail(
          input.principal.tenantId,
          input.orderId,
          client
        );
        if (!existingOrder) {
          throw notFound('Order not found.');
        }
        return existingOrder;
      }

      const order = await this.context.repositories.orders.findOrderByIdForUpdate(
        input.principal.tenantId,
        input.orderId,
        client
      );

      if (!order) {
        throw notFound('Order not found.');
      }

      if (!['completed', 'refunded'].includes(order.status)) {
        throw conflict('Only completed orders can be refunded.', 'order_not_refundable');
      }

      const current = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!current) {
        throw notFound('Order not found.');
      }

      const capturedSoFar = capturedAmount(current.payments);
      const refundedSoFar = refundedAmount(current.payments);

      if (capturedSoFar === 0) {
        throw conflict('The order has no captured payments to refund.', 'no_captured_payments');
      }

      if (refundedSoFar + input.amountMinor > capturedSoFar) {
        throw conflict('Refund amount exceeds the captured total.', 'refund_exceeds_capture');
      }

      await this.context.repositories.orders.createPaymentAttempt(
        {
          amountMinor: input.amountMinor,
          failureCode: null,
          failureMessage: null,
          idempotencyKey: input.idempotencyKey,
          metadata: {
            ...(input.metadata ?? {}),
            reason: input.reason ?? null
          },
          orderId: order.id,
          paymentType: 'refund',
          provider: input.provider,
          providerPaymentId: input.providerPaymentId,
          status: 'refunded'
        },
        client
      );

      const refundedAfter = refundedSoFar + input.amountMinor;

      if (refundedAfter >= capturedSoFar && order.status !== 'refunded') {
        await this.context.repositories.orders.updateOrderSnapshot(
          {
            orderId: order.id,
            status: 'refunded'
          },
          client
        );

        await this.context.repositories.orders.appendStatusHistory(
          {
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            metadata: {
              amountMinor: input.amountMinor,
              provider: input.provider,
              providerPaymentId: input.providerPaymentId,
              reason: input.reason ?? null
            },
            nextStatus: 'refunded',
            orderId: order.id,
            previousStatus: order.status,
            reason: 'payment_refunded'
          },
          client
        );
      }

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: order.id,
          payload: {
            amountMinor: input.amountMinor,
            orderId: order.id,
            provider: input.provider,
            providerPaymentId: input.providerPaymentId,
            refundedMinor: refundedAfter,
            tenantId: order.tenantId
          },
          topic: 'orders.payment.refunded'
        },
        client
      );

      if (refundedAfter >= capturedSoFar) {
        await this.context.repositories.outbox.enqueue(
          {
            eventKey: order.id,
            payload: {
              orderId: order.id,
              tenantId: order.tenantId
            },
            topic: 'orders.order.refunded'
          },
          client
        );
      }

      this.context.metrics.paymentCounter.inc({ operation: 'refund', outcome: 'success' });

      const detail = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!detail) {
        throw new Error('Refunded order could not be loaded.');
      }

      return detail;
    });
  }
}
