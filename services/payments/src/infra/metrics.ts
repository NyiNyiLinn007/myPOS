import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class PaymentsMetrics {
  public readonly registry: Registry;
  public readonly operationCounter: Counter<'operation' | 'outcome' | 'provider'>;
  public readonly webhookCounter: Counter<'event_type' | 'outcome' | 'provider'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.operationCounter = new Counter({
      help: 'Payment operations by provider and outcome',
      labelNames: ['operation', 'outcome', 'provider'],
      name: 'payments_operations_total',
      registers: [this.registry]
    });

    this.webhookCounter = new Counter({
      help: 'Webhook processing outcomes by provider and event type',
      labelNames: ['event_type', 'outcome', 'provider'],
      name: 'payments_webhooks_total',
      registers: [this.registry]
    });

    this.requestHistogram = new Histogram({
      buckets: [0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1, 2],
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status_code'],
      name: 'http_request_duration_seconds',
      registers: [this.registry]
    });
  }
}
