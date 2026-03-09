import { notFound } from '../domain/errors';
import type {
  NotificationDeliveryView,
  NotificationsPrincipal
} from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetDeliveriesInput {
  receiptId: string;
  principal: NotificationsPrincipal;
}

export class GetDeliveriesUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetDeliveriesInput): Promise<NotificationDeliveryView> {
    const receipt = await this.context.repositories.notifications.getEventReceiptById(
      input.principal.tenantId,
      input.receiptId
    );

    if (!receipt) {
      throw notFound('Notification event receipt not found.');
    }

    return {
      deliveries: await this.context.repositories.notifications.listDeliveriesByReceiptId(
        input.principal.tenantId,
        input.receiptId
      ),
      receipt
    };
  }
}
