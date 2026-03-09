import { describe, expect, it } from 'vitest';

import { ProxyRequestUseCase } from '../../src/application/proxy-request-use-case';

import { createUnitTestContext } from '../helpers/fakes';

describe('ProxyRequestUseCase', () => {
  it('proxies authenticated requests, enriches headers, and appends audit records', async () => {
    const { context, gatewayAudit, httpClient } = createUnitTestContext();
    httpClient.handler = async () => ({
      body: Buffer.from('{"id":"order-1"}'),
      durationMs: 14,
      headers: {
        connection: 'keep-alive',
        'content-type': 'application/json',
        'x-upstream-stub': 'true'
      },
      statusCode: 201
    });

    const result = await new ProxyRequestUseCase(context).execute({
      body: {
        channel: 'pos'
      },
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer signed-token',
        'x-dev-tenant-id': '11111111-1111-1111-1111-111111111111'
      },
      method: 'POST',
      principal: {
        roles: ['cashier'],
        scopes: ['orders:write'],
        sub: 'cashier-1',
        tenantId: '11111111-1111-1111-1111-111111111111',
        tokenType: 'user'
      },
      requestId: 'request-1',
      url: '/api/v1/orders?expand=payments'
    });

    expect(result.routePath).toBe('/api/v1/orders');
    expect(result.service.upstreamUrl).toBe(
      `${context.config.upstreams.orders}/api/v1/orders?expand=payments`
    );
    expect(result.service.headers.connection).toBeUndefined();
    expect(httpClient.calls[0]).toMatchObject({
      body: '{"channel":"pos"}',
      headers: expect.objectContaining({
        authorization: 'Bearer signed-token',
        'x-gateway-principal-sub': 'cashier-1',
        'x-gateway-tenant-id': '11111111-1111-1111-1111-111111111111',
        'x-request-id': 'request-1'
      }),
      method: 'POST'
    });
    expect(gatewayAudit.items).toHaveLength(1);
    expect(gatewayAudit.items[0]?.upstreamService).toBe('orders');
  });

  it('serializes form bodies for oauth token routes', async () => {
    const { context, httpClient } = createUnitTestContext();

    await new ProxyRequestUseCase(context).execute({
      body: {
        grant_type: 'client_credentials',
        scope: 'gateway:read'
      },
      headers: {
        'content-type': 'application/x-www-form-urlencoded'
      },
      method: 'POST',
      principal: null,
      requestId: 'request-2',
      url: '/api/v1/oauth/token'
    });

    expect(httpClient.calls[0]?.body).toBe('grant_type=client_credentials&scope=gateway%3Aread');
  });

  it('rejects missing principals for protected routes', async () => {
    const { context } = createUnitTestContext();

    await expect(
      new ProxyRequestUseCase(context).execute({
        body: undefined,
        headers: {},
        method: 'GET',
        principal: null,
        requestId: 'request-3',
        url: '/api/v1/orders'
      })
    ).rejects.toMatchObject({
      code: 'missing_principal',
      statusCode: 400
    });
  });

  it('rejects paths that are not mapped to upstream services', async () => {
    const { context } = createUnitTestContext();

    await expect(
      new ProxyRequestUseCase(context).execute({
        body: undefined,
        headers: {},
        method: 'GET',
        principal: null,
        requestId: 'request-4',
        url: '/api/v1/unknown'
      })
    ).rejects.toMatchObject({
      code: 'not_found',
      statusCode: 404
    });
  });

  it('preserves binary request bodies when forwarding', async () => {
    const { context, httpClient } = createUnitTestContext();
    const payload = Buffer.from([0x1b, 0x40, 0x0a]);

    await new ProxyRequestUseCase(context).execute({
      body: payload,
      headers: {
        'content-type': 'application/octet-stream'
      },
      method: 'POST',
      principal: {
        roles: ['service'],
        scopes: ['notifications:write'],
        sub: 'svc-notifier',
        tenantId: '11111111-1111-1111-1111-111111111111',
        tokenType: 'service'
      },
      requestId: 'request-5',
      url: '/api/v1/internal/events'
    });

    expect(Buffer.isBuffer(httpClient.calls[0]?.body)).toBe(true);
    expect(httpClient.calls[0]?.body).toEqual(payload);
  });
});
