import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';

import { startCallbackServer, type CallbackServer } from '../helpers/callback-server';
import {
  resetDatabase,
  startIntegrationHarness,
  type IntegrationHarness
} from '../helpers/postgres-test-container';

describe('notifications service integration', () => {
  let callbacks: CallbackServer | undefined;
  let harness: IntegrationHarness | undefined;
  let skipReason: string | undefined;

  beforeAll(async () => {
    callbacks = await startCallbackServer();

    try {
      harness = await startIntegrationHarness();
    } catch (error) {
      skipReason = error instanceof Error ? error.message : 'Container runtime unavailable';
    }
  }, 120_000);

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }

    if (callbacks) {
      await callbacks.stop();
    }
  });

  beforeEach(async () => {
    callbacks?.clear();

    if (harness) {
      await resetDatabase(harness.pool);
    }
  });

  const writeHeaders = {
    'x-dev-roles': 'tenant_admin,service',
    'x-dev-scopes': 'notifications:write,notifications:read',
    'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
  };

  const readHeaders = {
    'x-dev-roles': 'tenant_admin,store_manager,service',
    'x-dev-scopes': 'notifications:write,notifications:read',
    'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
  };

  it(
    'registers a signed webhook subscription, ingests an event, and records a delivered callback',
    async (testContext) => {
      if (!harness || !callbacks) {
        testContext.skip(skipReason ?? 'Container runtime unavailable');
        return;
      }

      const context = createApplicationContext(harness.config);
      const app = await buildApp(context);

      try {
        const registered = await app.inject({
          headers: writeHeaders,
          method: 'POST',
          payload: {
            callbackUrl: callbacks.url('/orders-signed'),
            eventPatterns: ['orders.*'],
            name: 'orders-webhook',
            signingSecret: 'webhook-secret-1'
          },
          url: '/api/v1/subscriptions'
        });

        const ingested = await app.inject({
          headers: writeHeaders,
          method: 'POST',
          payload: {
            eventId: 'evt-1',
            eventType: 'orders.submitted',
            payload: {
              orderId: 'order-1'
            },
            sourceService: 'orders',
            subjectId: 'order-1'
          },
          url: '/api/v1/internal/events'
        });

        const deliveryReceipt = ingested.json<{
          deliveries: Array<{ id: string; status: string }>;
          receiptId: string;
        }>();
        const deliveries = await app.inject({
          headers: readHeaders,
          method: 'GET',
          url: `/api/v1/event-receipts/${deliveryReceipt.receiptId}/deliveries`
        });
        const callbackCall = callbacks.getCalls('/orders-signed')[0];

        expect(registered.statusCode).toBe(201);
        expect(ingested.statusCode).toBe(200);
        expect(deliveryReceipt.deliveries[0]?.status).toBe('delivered');
        expect(deliveries.statusCode).toBe(200);
        expect(callbackCall?.headers['x-notifications-signature']).toBeTruthy();
      } finally {
        await app.close();
        await context.database.close();
      }
    },
    15_000
  );

  it(
    'deduplicates repeated event ingestion requests',
    async (testContext) => {
      if (!harness || !callbacks) {
        testContext.skip(skipReason ?? 'Container runtime unavailable');
        return;
      }

      const context = createApplicationContext(harness.config);
      const app = await buildApp(context);

      try {
        await app.inject({
          headers: writeHeaders,
          method: 'POST',
          payload: {
            callbackUrl: callbacks.url('/orders-duplicate'),
            eventPatterns: ['orders.*'],
            name: 'orders-webhook'
          },
          url: '/api/v1/subscriptions'
        });

        const first = await app.inject({
          headers: writeHeaders,
          method: 'POST',
          payload: {
            eventId: 'evt-duplicate',
            eventType: 'orders.submitted',
            payload: {
              orderId: 'order-1'
            },
            sourceService: 'orders',
            subjectId: 'order-1'
          },
          url: '/api/v1/internal/events'
        });
        const second = await app.inject({
          headers: writeHeaders,
          method: 'POST',
          payload: {
            eventId: 'evt-duplicate',
            eventType: 'orders.submitted',
            payload: {
              orderId: 'order-1'
            },
            sourceService: 'orders',
            subjectId: 'order-1'
          },
          url: '/api/v1/internal/events'
        });

        const firstBody = first.json<{ receiptId: string }>();
        const secondBody = second.json<{ duplicate: boolean; receiptId: string }>();

        expect(first.statusCode).toBe(200);
        expect(secondBody.duplicate).toBe(true);
        expect(secondBody.receiptId).toBe(firstBody.receiptId);
        expect(callbacks.getCalls('/orders-duplicate')).toHaveLength(1);
      } finally {
        await app.close();
        await context.database.close();
      }
    },
    15_000
  );

  it(
    'records a failed delivery and succeeds on retry',
    async (testContext) => {
      if (!harness || !callbacks) {
        testContext.skip(skipReason ?? 'Container runtime unavailable');
        return;
      }

      callbacks.setResponseSequence('/flaky', [500, 202]);

      const context = createApplicationContext(harness.config);
      const app = await buildApp(context);

      try {
        await app.inject({
          headers: writeHeaders,
          method: 'POST',
          payload: {
            callbackUrl: callbacks.url('/flaky'),
            eventPatterns: ['orders.*'],
            name: 'flaky-webhook'
          },
          url: '/api/v1/subscriptions'
        });

        const ingested = await app.inject({
          headers: writeHeaders,
          method: 'POST',
          payload: {
            eventId: 'evt-retry',
            eventType: 'orders.cancelled',
            payload: {
              orderId: 'order-2'
            },
            sourceService: 'orders',
            subjectId: 'order-2'
          },
          url: '/api/v1/internal/events'
        });

        const ingestedBody = ingested.json<{
          deliveries: Array<{ id: string; status: string }>;
        }>();
        const failedDeliveryId = ingestedBody.deliveries[0]?.id;

        const retried = await app.inject({
          headers: writeHeaders,
          method: 'POST',
          url: `/api/v1/deliveries/${failedDeliveryId}/retry`
        });
        const retriedBody = retried.json<{ status: string; attemptCount: number }>();

        expect(ingestedBody.deliveries[0]?.status).toBe('failed');
        expect(retried.statusCode).toBe(200);
        expect(retriedBody.status).toBe('delivered');
        expect(retriedBody.attemptCount).toBe(2);
        expect(callbacks.getCalls('/flaky')).toHaveLength(2);
      } finally {
        await app.close();
        await context.database.close();
      }
    },
    15_000
  );
});
