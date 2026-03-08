import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class OrdersMetrics {
  public readonly registry: Registry;
  public readonly orderCounter: Counter<'operation' | 'outcome'>;
  public readonly paymentCounter: Counter<'operation' | 'outcome'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.orderCounter = new Counter({
      help: 'Order lifecycle operations by outcome',
      labelNames: ['operation', 'outcome'],
      name: 'orders_operations_total',
      registers: [this.registry]
    });

    this.paymentCounter = new Counter({
      help: 'Payment lifecycle operations by outcome',
      labelNames: ['operation', 'outcome'],
      name: 'orders_payments_total',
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
