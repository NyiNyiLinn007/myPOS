import { describe, expect, it } from 'vitest';

import { GetDeliveriesUseCase } from '../../src/application/get-deliveries-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';
import { testPrincipal } from '../helpers/principal';

describe('GetDeliveriesUseCase', () => {
  it('returns the receipt and its deliveries', async () => {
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
    await fixture.notifications.createDelivery({
      eventReceiptId: receipt.id,
      eventType: receipt.eventType,
      subscriptionId: subscription.id
    });

    const view = await new GetDeliveriesUseCase(fixture.context).execute({
      principal: testPrincipal,
      receiptId: receipt.id
    });

    expect(view.receipt.id).toBe(receipt.id);
    expect(view.deliveries).toHaveLength(1);
  });

  it('returns not found when the receipt does not exist', async () => {
    const fixture = createUnitTestContext();

    await expect(
      new GetDeliveriesUseCase(fixture.context).execute({
        principal: testPrincipal,
        receiptId: 'missing-receipt'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
