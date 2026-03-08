import { randomUUID } from 'crypto';

import { normalizeCurrencyCode, type OrderDetail, type OrdersPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface CreateOrderInput {
  principal: OrdersPrincipal;
  storeId: string;
  currencyCode: string;
  note?: string | undefined;
}

const generateOrderNumber = (): string =>
  `ORD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID()
    .slice(0, 8)
    .toUpperCase()}`;

export class CreateOrderUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CreateOrderInput): Promise<OrderDetail> {
    return this.context.database.withTransaction(async (client) => {
      const order = await this.context.repositories.orders.createOrder(
        {
          createdBy: input.principal.sub,
          currencyCode: normalizeCurrencyCode(input.currencyCode),
          note: input.note?.trim() ?? null,
          orderNumber: generateOrderNumber(),
          storeId: input.storeId,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.orders.appendStatusHistory(
        {
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          metadata: {},
          nextStatus: 'draft',
          orderId: order.id,
          previousStatus: null,
          reason: 'order_created'
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: order.id,
          payload: {
            currencyCode: order.currencyCode,
            orderId: order.id,
            orderNumber: order.orderNumber,
            status: order.status,
            storeId: order.storeId,
            tenantId: order.tenantId
          },
          topic: 'orders.order.created'
        },
        client
      );

      this.context.metrics.orderCounter.inc({ operation: 'create', outcome: 'success' });

      const detail = await this.context.repositories.orders.getOrderDetail(
        input.principal.tenantId,
        order.id,
        client
      );

      if (!detail) {
        throw new Error('Created order could not be loaded.');
      }

      return detail;
    });
  }
}
