import { describe, expect, it } from 'vitest';

import { GetSubscriptionUseCase } from '../../src/application/get-subscription-use-case';
import { ListSubscriptionsUseCase } from '../../src/application/list-subscriptions-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';
import { testPrincipal } from '../helpers/principal';

describe('subscription query use cases', () => {
  it('lists tenant subscriptions and fetches a single subscription by id', async () => {
    const fixture = createUnitTestContext();
    const created = await fixture.notifications.createSubscription({
      callbackUrl: 'https://example.com/webhooks/orders',
      channel: 'webhook',
      createdBy: testPrincipal.sub,
      eventPatterns: ['orders.*'],
      name: 'orders-webhook',
      signingSecretEncrypted: null,
      tenantId: testPrincipal.tenantId
    });

    const listed = await new ListSubscriptionsUseCase(fixture.context).execute({
      principal: testPrincipal
    });
    const fetched = await new GetSubscriptionUseCase(fixture.context).execute({
      principal: testPrincipal,
      subscriptionId: created.id
    });

    expect(listed).toHaveLength(1);
    expect(fetched.id).toBe(created.id);
  });

  it('returns not found when the subscription does not exist', async () => {
    const fixture = createUnitTestContext();

    await expect(
      new GetSubscriptionUseCase(fixture.context).execute({
        principal: testPrincipal,
        subscriptionId: 'missing-subscription'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
