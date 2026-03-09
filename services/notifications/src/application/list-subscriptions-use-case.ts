import type { NotificationsPrincipal, NotificationSubscriptionRecord } from '../domain/models';

import type { ApplicationContext } from './context';

export interface ListSubscriptionsInput {
  principal: NotificationsPrincipal;
}

export class ListSubscriptionsUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ListSubscriptionsInput): Promise<NotificationSubscriptionRecord[]> {
    return this.context.repositories.notifications.listSubscriptions(input.principal.tenantId);
  }
}
