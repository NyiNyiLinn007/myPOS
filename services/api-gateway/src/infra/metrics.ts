import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class GatewayMetrics {
  public readonly registry: Registry;
  public readonly proxyCounter: Counter<'service' | 'status_code'>;
  public readonly upstreamHealthCounter: Counter<'service' | 'outcome'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.proxyCounter = new Counter({
      help: 'Gateway proxied requests by upstream and status code',
      labelNames: ['service', 'status_code'],
      name: 'gateway_proxy_requests_total',
      registers: [this.registry]
    });

    this.upstreamHealthCounter = new Counter({
      help: 'Gateway upstream health checks by outcome',
      labelNames: ['service', 'outcome'],
      name: 'gateway_upstream_health_checks_total',
      registers: [this.registry]
    });

    this.requestHistogram = new Histogram({
      buckets: [0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1, 2],
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status_code'],
      name: 'http_request_duration_seconds',
      registers: [this.registry]
    });
  }
}
