import { describe, expect, it } from 'vitest';

import { IngestEventUseCase } from '../../src/application/ingest-event-use-case';

import { createUnitTestContext } from '../helpers/fakes';
import { testPrincipal } from '../helpers/principal';

describe('IngestEventUseCase', () => {
  it('creates a receipt, dispatches matching deliveries, and records an audit event', async () => {
    const fixture = createUnitTestContext();
    await fixture.notifications.createSubscription({
      callbackUrl: 'https://example.com/webhooks/orders',
      channel: 'webhook',
      createdBy: testPrincipal.sub,
      eventPatterns: ['orders.*'],
      name: 'orders-webhook',
      signingSecretEncrypted: null,
      tenantId: testPrincipal.tenantId
    });
    await fixture.notifications.createSubscription({
      callbackUrl: 'https://example.com/webhooks/inventory',
      channel: 'webhook',
      createdBy: testPrincipal.sub,
      eventPatterns: ['inventory.*'],
      name: 'inventory-webhook',
      signingSecretEncrypted: null,
      tenantId: testPrincipal.tenantId
    });

    const result = await new IngestEventUseCase(fixture.context).execute({
      eventId: 'evt-1',
      eventType: 'orders.submitted',
      payload: {
        orderId: 'order-1'
      },
      principal: testPrincipal,
      sourceService: 'orders',
      subjectId: 'order-1'
    });

    expect(result.duplicate).toBe(false);
    expect(result.deliveryCount).toBe(1);
    expect(result.deliveries[0]?.status).toBe('delivered');
    expect(fixture.dispatcher.calls).toHaveLength(1);
    expect(fixture.auditLogs.items[0]?.action).toBe('notifications.event.received');
    expect(fixture.outbox.items[0]?.topic).toBe('notifications.event.received');
    expect(fixture.notifications.attempts.get(result.deliveries[0]!.id)).toHaveLength(1);
  });

  it('returns the existing receipt and deliveries when the event is retried', async () => {
    const fixture = createUnitTestContext();
    await fixture.notifications.createSubscription({
      callbackUrl: 'https://example.com/webhooks/orders',
      channel: 'webhook',
      createdBy: testPrincipal.sub,
      eventPatterns: ['orders.*'],
      name: 'orders-webhook',
      signingSecretEncrypted: null,
      tenantId: testPrincipal.tenantId
    });
    const useCase = new IngestEventUseCase(fixture.context);

    const first = await useCase.execute({
      eventId: 'evt-1',
      eventType: 'orders.submitted',
      payload: { orderId: 'order-1' },
      principal: testPrincipal,
      sourceService: 'orders',
      subjectId: 'order-1'
    });
    const second = await useCase.execute({
      eventId: 'evt-1',
      eventType: 'orders.submitted',
      payload: { orderId: 'order-1' },
      principal: testPrincipal,
      sourceService: 'orders',
      subjectId: 'order-1'
    });

    expect(second.duplicate).toBe(true);
    expect(second.receiptId).toBe(first.receiptId);
    expect(fixture.dispatcher.calls).toHaveLength(1);
  });

  it('records failed deliveries with a retry timestamp when dispatch fails', async () => {
    const fixture = createUnitTestContext();
    const retryAt = new Date('2026-03-09T12:30:00.000Z');

    fixture.dispatcher.results.push({
      deliveredAt: null,
      errorMessage: 'Webhook returned HTTP 500.',
      nextAttemptAt: retryAt,
      responseStatusCode: 500,
      status: 'failed'
    });
    await fixture.notifications.createSubscription({
      callbackUrl: 'https://example.com/webhooks/orders',
      channel: 'webhook',
      createdBy: testPrincipal.sub,
      eventPatterns: ['orders.*'],
      name: 'orders-webhook',
      signingSecretEncrypted: null,
      tenantId: testPrincipal.tenantId
    });

    const result = await new IngestEventUseCase(fixture.context).execute({
      eventId: 'evt-2',
      eventType: 'orders.cancelled',
      payload: { orderId: 'order-2' },
      principal: testPrincipal,
      sourceService: 'orders',
      subjectId: 'order-2'
    });

    expect(result.deliveries[0]?.status).toBe('failed');
    expect(result.deliveries[0]?.nextAttemptAt?.toISOString()).toBe(retryAt.toISOString());
    expect(result.deliveries[0]?.lastResponseStatusCode).toBe(500);
  });
});
