import { describe, expect, it } from 'vitest';

import { RegisterSubscriptionUseCase } from '../../src/application/register-subscription-use-case';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';
import { testPrincipal } from '../helpers/principal';

describe('RegisterSubscriptionUseCase', () => {
  it('creates a subscription, audit log entry, and outbox event', async () => {
    const fixture = createUnitTestContext();
    const useCase = new RegisterSubscriptionUseCase(fixture.context);

    const created = await useCase.execute({
      callbackUrl: 'https://example.com/webhooks/orders',
      eventPatterns: [' orders.* '],
      name: 'orders-webhook',
      principal: testPrincipal,
      signingSecret: 'top-secret-value'
    });

    const stored = fixture.notifications.subscriptions.get(created.id);

    expect(created.eventPatterns).toEqual(['orders.*']);
    expect(stored?.signingSecretEncrypted).toBeTruthy();
    expect(stored?.signingSecretEncrypted).not.toBe('top-secret-value');
    expect(fixture.auditLogs.items[0]?.action).toBe('notifications.subscription.created');
    expect(fixture.outbox.items[0]?.topic).toBe('notifications.subscription.created');
  });

  it('returns the existing subscription for idempotent retries', async () => {
    const fixture = createUnitTestContext();
    const useCase = new RegisterSubscriptionUseCase(fixture.context);

    const first = await useCase.execute({
      callbackUrl: 'https://example.com/webhooks/orders',
      eventPatterns: ['orders.*'],
      name: 'orders-webhook',
      principal: testPrincipal
    });
    const second = await useCase.execute({
      callbackUrl: 'https://example.com/webhooks/orders',
      eventPatterns: ['orders.*'],
      name: 'orders-webhook',
      principal: testPrincipal
    });

    expect(second.id).toBe(first.id);
    expect(fixture.auditLogs.items).toHaveLength(1);
  });

  it('rejects conflicting subscription names or empty event patterns', async () => {
    const fixture = createUnitTestContext();
    const useCase = new RegisterSubscriptionUseCase(fixture.context);

    await useCase.execute({
      callbackUrl: 'https://example.com/webhooks/orders',
      eventPatterns: ['orders.*'],
      name: 'orders-webhook',
      principal: testPrincipal
    });

    await expect(
      useCase.execute({
        callbackUrl: 'https://example.com/webhooks/payments',
        eventPatterns: ['payments.*'],
        name: 'orders-webhook',
        principal: testPrincipal
      })
    ).rejects.toBeInstanceOf(DomainError);

    await expect(
      useCase.execute({
        callbackUrl: 'https://example.com/webhooks/empty',
        eventPatterns: ['   '],
        name: 'empty-patterns',
        principal: testPrincipal
      })
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('rejects signing secrets when encryption is unavailable', async () => {
    const fixture = createUnitTestContext({
      notificationsEncryptionKeyBase64: undefined
    });
    const useCase = new RegisterSubscriptionUseCase(fixture.context);

    await expect(
      useCase.execute({
        callbackUrl: 'https://example.com/webhooks/orders',
        eventPatterns: ['orders.*'],
        name: 'orders-webhook',
        principal: testPrincipal,
        signingSecret: 'top-secret-value'
      })
    ).rejects.toBeInstanceOf(DomainError);
  });
});
