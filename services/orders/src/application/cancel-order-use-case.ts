import { conflict, notFound } from '../domain/errors';
import type { OrderDetail, OrdersPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface CancelOrderInput {
  principal: OrdersPrincipal;
  orderId: string;
  reason?: string | undefined;
}

export class CancelOrderUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CancelOrderInput): Promise<OrderDetail> {
    return this.context.database.withTransaction(async (client) => {
      const order = await this.context.repositories.orders.findOrderByIdForUpdate(
        input.principal.tenantId,
        input.orderId,
        client
      );

      if (!order) {
        throw notFound('Order not found.');
      }

      if (order.status === 'cancelled') {
        const existing = await this.context.repositories.orders.getOrderDetail(
          input.principal.tenantId,
          input.orderId,
          client
        );

        if (!existing) {
          throw notFound('Order not found.');
        }

        return existing;
      }

      if (['completed', 'refunded'].includes(order.status)) {
        throw conflict('Completed or refunded orders cannot be cancelled.', 'order_not_cancellable');
      }

      const current = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!current) {
        throw notFound('Order not found.');
      }

      await this.context.repositories.orders.updateOrderSnapshot(
        {
          orderId: order.id,
          status: 'cancelled'
        },
        client
      );

      await this.context.repositories.orders.appendStatusHistory(
        {
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          metadata: {
            reason: input.reason ?? null
          },
          nextStatus: 'cancelled',
          orderId: order.id,
          previousStatus: order.status,
          reason: 'order_cancelled'
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: order.id,
          payload: {
            orderId: order.id,
            reason: input.reason ?? null,
            tenantId: order.tenantId
          },
          topic: 'orders.order.cancelled'
        },
        client
      );

      if (current.reservationKey) {
        await this.context.repositories.outbox.enqueue(
          {
            eventKey: current.reservationKey,
            payload: {
              orderId: order.id,
              reservationKey: current.reservationKey,
              tenantId: order.tenantId
            },
            topic: 'inventory.stock.release_requested'
          },
          client
        );
      }

      const latestAuthorization = [...current.payments]
        .reverse()
        .find((payment) => payment.paymentType === 'authorization' && payment.status === 'authorized');

      if (latestAuthorization) {
        await this.context.repositories.outbox.enqueue(
          {
            eventKey: latestAuthorization.id,
            payload: {
              orderId: order.id,
              provider: latestAuthorization.provider,
              providerPaymentId: latestAuthorization.providerPaymentId,
              tenantId: order.tenantId
            },
            topic: 'payments.void.requested'
          },
          client
        );
      }

      this.context.metrics.orderCounter.inc({ operation: 'cancel', outcome: 'success' });

      const detail = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!detail) {
        throw new Error('Cancelled order could not be loaded.');
      }

      return detail;
    });
  }
}
