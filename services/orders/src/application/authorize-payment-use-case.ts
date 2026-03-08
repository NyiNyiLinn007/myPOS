import { conflict, notFound } from '../domain/errors';
import type { OrderDetail, OrdersPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface AuthorizePaymentInput {
  principal: OrdersPrincipal;
  orderId: string;
  provider: string;
  providerPaymentId: string;
  idempotencyKey: string;
  amountMinor: number;
  metadata?: Record<string, unknown> | undefined;
}

export class AuthorizePaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: AuthorizePaymentInput): Promise<OrderDetail> {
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

      if (order.status !== 'awaiting_payment') {
        throw conflict('Only orders awaiting payment can be authorized.', 'order_not_authorizable');
      }

      if (input.amountMinor < order.totalMinor) {
        throw conflict('Authorized amount must cover the order total.', 'insufficient_authorization');
      }

      await this.context.repositories.orders.createPaymentAttempt(
        {
          amountMinor: input.amountMinor,
          failureCode: null,
          failureMessage: null,
          idempotencyKey: input.idempotencyKey,
          metadata: input.metadata ?? {},
          orderId: order.id,
          paymentType: 'authorization',
          provider: input.provider,
          providerPaymentId: input.providerPaymentId,
          status: 'authorized'
        },
        client
      );

      await this.context.repositories.orders.updateOrderSnapshot(
        {
          orderId: order.id,
          status: 'authorized'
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
            providerPaymentId: input.providerPaymentId
          },
          nextStatus: 'authorized',
          orderId: order.id,
          previousStatus: order.status,
          reason: 'payment_authorized'
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: order.id,
          payload: {
            amountMinor: input.amountMinor,
            orderId: order.id,
            provider: input.provider,
            providerPaymentId: input.providerPaymentId,
            tenantId: order.tenantId
          },
          topic: 'orders.payment.authorized'
        },
        client
      );

      this.context.metrics.paymentCounter.inc({ operation: 'authorize', outcome: 'success' });

      const detail = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!detail) {
        throw new Error('Authorized order could not be loaded.');
      }

      return detail;
    });
  }
}
