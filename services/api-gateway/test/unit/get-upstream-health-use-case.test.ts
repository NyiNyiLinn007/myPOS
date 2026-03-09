import { describe, expect, it } from 'vitest';

import { GetUpstreamHealthUseCase } from '../../src/application/get-upstream-health-use-case';
import { badGateway } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

describe('GetUpstreamHealthUseCase', () => {
  it('reports healthy upstreams when readiness checks succeed', async () => {
    const { context, httpClient } = createUnitTestContext();
    httpClient.handler = async () => ({
      body: Buffer.from('{"status":"ready"}'),
      durationMs: 12,
      headers: {
        'content-type': 'application/json'
      },
      statusCode: 200
    });

    const result = await new GetUpstreamHealthUseCase(context).execute();

    expect(result).toHaveLength(6);
    expect(result.every((item) => item.healthy)).toBe(true);
    expect(httpClient.calls[0]?.url.endsWith('/health/ready')).toBe(true);
  });

  it('marks failing upstreams as unhealthy when requests throw', async () => {
    const { context, httpClient } = createUnitTestContext();
    httpClient.handler = async (input) => {
      if (input.url.startsWith(context.config.upstreams.payments)) {
        throw badGateway('upstream failed');
      }

      return {
        body: Buffer.from('{}'),
        durationMs: 7,
        headers: {},
        statusCode: 200
      };
    };

    const result = await new GetUpstreamHealthUseCase(context).execute();
    const payments = result.find((item) => item.service === 'payments');

    expect(payments).toEqual({
      healthy: false,
      latencyMs: null,
      service: 'payments',
      statusCode: null,
      url: context.config.upstreams.payments
    });
  });
});
