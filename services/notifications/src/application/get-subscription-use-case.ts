import { notFound } from '../domain/errors';
import type { NotificationsPrincipal, NotificationSubscriptionRecord } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetSubscriptionInput {
  subscriptionId: string;
  principal: NotificationsPrincipal;
}

export class GetSubscriptionUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetSubscriptionInput): Promise<NotificationSubscriptionRecord> {
    const subscription = await this.context.repositories.notifications.getSubscriptionById(
      input.principal.tenantId,
      input.subscriptionId
    );

    if (!subscription) {
      throw notFound('Notification subscription not found.');
    }

    return subscription;
  }
}
