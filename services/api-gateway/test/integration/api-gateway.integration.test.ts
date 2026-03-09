import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';

import {
  resetDatabase,
  startIntegrationHarness,
  type IntegrationHarness
} from '../helpers/postgres-test-container';
import {
  startUpstreamStubServer,
  type UpstreamStubServer
} from '../helpers/upstream-stub-server';

describe('api gateway integration', () => {
  let harness: IntegrationHarness | undefined;
  let upstream: UpstreamStubServer | undefined;
  let skipReason: string | undefined;

  beforeAll(async () => {
    try {
      upstream = await startUpstreamStubServer();
      harness = await startIntegrationHarness({
        upstreams: {
          auth: upstream.baseUrl,
          catalog: upstream.baseUrl,
          notifications: upstream.baseUrl,
          orders: upstream.baseUrl,
          payments: upstream.baseUrl,
          reconciliation: upstream.baseUrl
        }
      });
    } catch (error) {
      skipReason = error instanceof Error ? error.message : 'Container runtime unavailable';
    }
  }, 120_000);

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }

    if (upstream) {
      await upstream.stop();
    }
  });

  beforeEach(async () => {
    if (harness) {
      await resetDatabase(harness.pool);
    }

    if (upstream) {
      upstream.requests.length = 0;
      upstream.setHealthStatus(200);
    }
  });

  const devHeaders = {
    'x-dev-roles': 'tenant_admin,platform_admin',
    'x-dev-scopes': 'gateway:read,orders:write',
    'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
  };

  it('lists routes and upstream health via the admin endpoints', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const routesResponse = await app.inject({
      headers: devHeaders,
      method: 'GET',
      url: '/api/v1/gateway/routes'
    });
    const upstreamsResponse = await app.inject({
      headers: devHeaders,
      method: 'GET',
      url: '/api/v1/gateway/upstreams'
    });

    expect(routesResponse.statusCode).toBe(200);
    expect(routesResponse.json<{ items: Array<{ pathPrefix: string }> }>().items[0]?.pathPrefix).toBe(
      '/api/v1/admin'
    );
    expect(upstreamsResponse.statusCode).toBe(200);
    expect(
      upstreamsResponse.json<{ items: Array<{ healthy: boolean; service: string }> }>().items
    ).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ healthy: true, service: 'auth' }),
        expect.objectContaining({ healthy: true, service: 'orders' })
      ])
    );

    await app.close();
    await context.database.close();
  });

  it('proxies form-encoded auth requests to the upstream service', async (testContext) => {
    if (!harness || !upstream) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const response = await app.inject({
      headers: {
        'content-type': 'application/x-www-form-urlencoded'
      },
      method: 'POST',
      payload: {
        grant_type: 'client_credentials',
        scope: 'gateway:read'
      },
      url: '/api/v1/oauth/token'
    });

    expect(response.statusCode).toBe(200);
    expect(upstream.requests[0]).toMatchObject({
      body: {
        grant_type: 'client_credentials',
        scope: 'gateway:read'
      },
      method: 'POST',
      url: '/api/v1/oauth/token'
    });

    await app.close();
    await context.database.close();
  });

  it('proxies authenticated order requests and persists audit records', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const response = await app.inject({
      headers: {
        ...devHeaders,
        'content-type': 'application/json'
      },
      method: 'POST',
      payload: {
        orderNumber: 'POS-1001'
      },
      url: '/api/v1/orders'
    });

    const auditRows = await context.database.query<{
      route_path: string;
      status_code: number;
      tenant_id: string | null;
      upstream_service: string;
    }>(`
      SELECT route_path, status_code, tenant_id, upstream_service
      FROM gateway_request_audit
      ORDER BY sequence_no DESC
      LIMIT 1
    `);

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-upstream-stub']).toBe('true');
    expect(auditRows.rows[0]).toMatchObject({
      route_path: '/api/v1/orders',
      status_code: 200,
      tenant_id: '11111111-1111-1111-1111-111111111111',
      upstream_service: 'orders'
    });

    await app.close();
    await context.database.close();
  });
});
