import { conflict, notFound } from '../domain/errors';
import type { OrderDetail, OrdersPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface SubmitOrderInput {
  principal: OrdersPrincipal;
  orderId: string;
}

export class SubmitOrderUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: SubmitOrderInput): Promise<OrderDetail> {
    return this.context.database.withTransaction(async (client) => {
      const order = await this.context.repositories.orders.findOrderByIdForUpdate(
        input.principal.tenantId,
        input.orderId,
        client
      );

      if (!order) {
        throw notFound('Order not found.');
      }

      if (order.status !== 'draft') {
        throw conflict('Only draft orders can be submitted.', 'order_not_submittable');
      }

      const current = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        input.orderId,
        client
      );

      if (!current) {
        throw notFound('Order not found.');
      }

      if (current.lines.length === 0) {
        throw conflict('An order must have at least one line before submission.', 'empty_order');
      }

      if (current.totalMinor <= 0) {
        throw conflict('An order total must be greater than zero before submission.', 'zero_total');
      }

      const reservationKey = current.reservationKey ?? `order:${current.orderNumber}`;

      await this.context.repositories.orders.updateOrderSnapshot(
        {
          orderId: current.id,
          reservationKey,
          status: 'awaiting_payment'
        },
        client
      );

      await this.context.repositories.orders.appendStatusHistory(
        {
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          metadata: {
            reservationKey
          },
          nextStatus: 'awaiting_payment',
          orderId: current.id,
          previousStatus: current.status,
          reason: 'order_submitted'
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: current.id,
          payload: {
            currencyCode: current.currencyCode,
            lines: current.lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity
            })),
            orderId: current.id,
            reservationKey,
            storeId: current.storeId,
            tenantId: current.tenantId,
            totalMinor: current.totalMinor
          },
          topic: 'orders.order.submitted'
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: reservationKey,
          payload: {
            orderId: current.id,
            reservationKey,
            storeId: current.storeId,
            tenantId: current.tenantId
          },
          topic: 'inventory.stock.reserve_requested'
        },
        client
      );

      this.context.metrics.orderCounter.inc({ operation: 'submit', outcome: 'success' });

      const detail = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        current.id,
        client
      );

      if (!detail) {
        throw new Error('Submitted order could not be loaded.');
      }

      return detail;
    });
  }
}
