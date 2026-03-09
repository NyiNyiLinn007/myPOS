import { describe, expect, it } from 'vitest';

import { RetryDeliveryUseCase } from '../../src/application/retry-delivery-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';
import { testPrincipal } from '../helpers/principal';

const seedFailedDelivery = async () => {
  const fixture = createUnitTestContext();
  const subscription = await fixture.notifications.createSubscription({
    callbackUrl: 'https://example.com/webhooks/orders',
    channel: 'webhook',
    createdBy: testPrincipal.sub,
    eventPatterns: ['orders.*'],
    name: 'orders-webhook',
    signingSecretEncrypted: null,
    tenantId: testPrincipal.tenantId
  });
  const receipt = await fixture.notifications.createEventReceipt(testPrincipal.tenantId, {
    eventId: 'evt-1',
    eventType: 'orders.submitted',
    occurredAt: new Date('2026-03-09T12:00:00.000Z'),
    payload: { orderId: 'order-1' },
    sourceService: 'orders',
    subjectId: 'order-1'
  });
  const delivery = await fixture.notifications.createDelivery({
    eventReceiptId: receipt.id,
    eventType: receipt.eventType,
    subscriptionId: subscription.id
  });

  await fixture.notifications.updateDelivery({
    attemptCount: 1,
    deliveredAt: null,
    deliveryId: delivery.id,
    lastError: 'Webhook returned HTTP 500.',
    lastResponseStatusCode: 500,
    nextAttemptAt: new Date('2026-03-09T12:05:00.000Z'),
    status: 'failed'
  });

  return {
    deliveryId: delivery.id,
    fixture,
    subscriptionId: subscription.id
  };
};

describe('RetryDeliveryUseCase', () => {
  it('retries a failed delivery and appends audit/attempt records', async () => {
    const { deliveryId, fixture } = await seedFailedDelivery();
    const useCase = new RetryDeliveryUseCase(fixture.context);

    const retried = await useCase.execute({
      deliveryId,
      principal: testPrincipal
    });

    expect(retried.status).toBe('delivered');
    expect(retried.attemptCount).toBe(2);
    expect(fixture.notifications.attempts.get(deliveryId)).toHaveLength(1);
    expect(fixture.auditLogs.items[0]?.action).toBe('notifications.delivery.retried');
  });

  it('returns delivered notifications idempotently without redispatching', async () => {
    const { deliveryId, fixture } = await seedFailedDelivery();

    await fixture.notifications.updateDelivery({
      attemptCount: 2,
      deliveredAt: new Date('2026-03-09T12:10:00.000Z'),
      deliveryId,
      lastError: null,
      lastResponseStatusCode: 200,
      nextAttemptAt: null,
      status: 'delivered'
    });

    const result = await new RetryDeliveryUseCase(fixture.context).execute({
      deliveryId,
      principal: testPrincipal
    });

    expect(result.status).toBe('delivered');
    expect(fixture.dispatcher.calls).toHaveLength(0);
    expect(fixture.auditLogs.items).toHaveLength(0);
  });

  it('rejects missing deliveries and inactive subscriptions', async () => {
    const { deliveryId, fixture, subscriptionId } = await seedFailedDelivery();
    const useCase = new RetryDeliveryUseCase(fixture.context);
    const subscription = fixture.notifications.subscriptions.get(subscriptionId)!;

    subscription.active = false;
    fixture.notifications.subscriptions.set(subscriptionId, {
      ...subscription
    });

    await expect(
      useCase.execute({
        deliveryId: 'missing-delivery',
        principal: testPrincipal
      })
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      useCase.execute({
        deliveryId,
        principal: testPrincipal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
