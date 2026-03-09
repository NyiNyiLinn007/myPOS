import type { UpstreamHealthResult, UpstreamServiceName } from '../domain/models';

import type { ApplicationContext } from './context';

export class GetUpstreamHealthUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(): Promise<UpstreamHealthResult[]> {
    const checks = Object.entries(this.context.config.upstreams).map(async ([service, baseUrl]) => {
      try {
        const response = await this.context.httpClient.request({
          headers: {
            accept: 'application/json'
          },
          method: 'GET',
          url: `${baseUrl}/health/ready`
        });

        const healthy = response.statusCode >= 200 && response.statusCode < 300;
        this.context.metrics.upstreamHealthCounter.inc({
          outcome: healthy ? 'healthy' : 'unhealthy',
          service
        });

        return {
          healthy,
          latencyMs: response.durationMs,
          service: service as UpstreamServiceName,
          statusCode: response.statusCode,
          url: baseUrl
        } satisfies UpstreamHealthResult;
      } catch {
        this.context.metrics.upstreamHealthCounter.inc({
          outcome: 'error',
          service
        });

        return {
          healthy: false,
          latencyMs: null,
          service: service as UpstreamServiceName,
          statusCode: null,
          url: baseUrl
        } satisfies UpstreamHealthResult;
      }
    });

    return Promise.all(checks);
  }
}
