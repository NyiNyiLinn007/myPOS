import { badRequest, conflict, notFound } from '../domain/errors';
import {
  calculateOrderTotals,
  normalizeSku,
  type OrderDetail,
  type OrderLineInput,
  type OrdersPrincipal
} from '../domain/models';

import type { ApplicationContext } from './context';

export interface ReplaceOrderLinesInput {
  principal: OrdersPrincipal;
  orderId: string;
  lines: OrderLineInput[];
}

export class ReplaceOrderLinesUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ReplaceOrderLinesInput): Promise<OrderDetail> {
    if (input.lines.length === 0) {
      throw badRequest('At least one order line is required.', 'missing_lines');
    }

    for (const line of input.lines) {
      if (line.quantity <= 0) {
        throw badRequest('Line quantity must be greater than zero.', 'invalid_quantity');
      }
    }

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
        throw conflict('Only draft orders can be edited.', 'order_not_editable');
      }

      const totals = calculateOrderTotals(
        input.lines.map((line) => ({
          ...line,
          productName: line.productName.trim(),
          sku: normalizeSku(line.sku)
        }))
      );

      await this.context.repositories.orders.replaceOrderLines(
        {
          lines: totals.lines,
          orderId: order.id
        },
        client
      );

      await this.context.repositories.orders.updateOrderSnapshot(
        {
          orderId: order.id,
          subtotalMinor: totals.subtotalMinor,
          taxTotalMinor: totals.taxTotalMinor,
          totalMinor: totals.totalMinor
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: order.id,
          payload: {
            lineCount: totals.lines.length,
            orderId: order.id,
            subtotalMinor: totals.subtotalMinor,
            taxTotalMinor: totals.taxTotalMinor,
            tenantId: order.tenantId,
            totalMinor: totals.totalMinor
          },
          topic: 'orders.order.lines_replaced'
        },
        client
      );

      this.context.metrics.orderCounter.inc({ operation: 'replace_lines', outcome: 'success' });

      const detail = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!detail) {
        throw new Error('Updated order could not be loaded.');
      }

      return detail;
    });
  }
}
