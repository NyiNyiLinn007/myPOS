import { afterEach, describe, expect, it, vi } from 'vitest';

import { FetchHttpClient } from '../../src/infra/http-client';

describe('FetchHttpClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('forwards requests and normalizes response headers', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        headers: {
          'content-type': 'application/json',
          'x-upstream-stub': 'true'
        },
        status: 201
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new FetchHttpClient({ outboundTimeoutMs: 5_000 });
    const response = await client.request({
      body: '{"ok":true}',
      headers: {
        'content-type': 'application/json'
      },
      method: 'POST',
      url: 'http://127.0.0.1:4101/api/v1/orders'
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:4101/api/v1/orders',
      expect.objectContaining({
        body: '{"ok":true}',
        method: 'POST'
      })
    );
    expect(response.statusCode).toBe(201);
    expect(response.headers['x-upstream-stub']).toBe('true');
  });

  it('maps timeout failures to gateway timeout errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new DOMException('request timed out', 'TimeoutError'))
    );

    const client = new FetchHttpClient({ outboundTimeoutMs: 50 });

    await expect(
      client.request({
        headers: {},
        method: 'GET',
        url: 'http://127.0.0.1:4101/health/ready'
      })
    ).rejects.toMatchObject({
      code: 'gateway_timeout',
      statusCode: 504
    });
  });

  it('maps unexpected fetch failures to bad gateway errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('socket hang up')));

    const client = new FetchHttpClient({ outboundTimeoutMs: 5_000 });

    await expect(
      client.request({
        headers: {},
        method: 'GET',
        url: 'http://127.0.0.1:4101/health/ready'
      })
    ).rejects.toMatchObject({
      code: 'bad_gateway',
      statusCode: 502
    });
  });

  it('maps abort failures to gateway timeout errors', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    );

    const client = new FetchHttpClient({ outboundTimeoutMs: 50 });

    await expect(
      client.request({
        headers: {},
        method: 'GET',
        url: 'http://127.0.0.1:4101/health/ready'
      })
    ).rejects.toMatchObject({
      code: 'gateway_timeout',
      statusCode: 504
    });
  });

  it('omits the request body when no payload is supplied', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new FetchHttpClient({ outboundTimeoutMs: 5_000 });
    await client.request({
      headers: {},
      method: 'GET',
      url: 'http://127.0.0.1:4101/health/ready'
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:4101/health/ready',
      expect.not.objectContaining({
        body: expect.anything()
      })
    );
  });
});
