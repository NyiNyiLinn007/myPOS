import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class SimulatorMetrics {
  public readonly registry: Registry;
  public readonly operationCounter: Counter<'operation' | 'outcome'>;
  public readonly webhookDispatchCounter: Counter<'outcome' | 'webhook_type'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.operationCounter = new Counter({
      help: 'Simulator payment operations by outcome',
      labelNames: ['operation', 'outcome'],
      name: 'psp_simulator_operations_total',
      registers: [this.registry]
    });

    this.webhookDispatchCounter = new Counter({
      help: 'Simulator webhook dispatch outcomes by type',
      labelNames: ['outcome', 'webhook_type'],
      name: 'psp_simulator_webhook_dispatch_total',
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
