import { notFound } from '../domain/errors';
import type { OrdersPrincipal } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetOrderInput {
  principal: OrdersPrincipal;
  orderId: string;
}

export class GetOrderUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetOrderInput) {
    const order = await this.context.repositories.orders.getOrderDetail(
      input.principal.tenantId,
      input.orderId
    );

    if (!order) {
      throw notFound('Order not found.');
    }

    return order;
  }
}
