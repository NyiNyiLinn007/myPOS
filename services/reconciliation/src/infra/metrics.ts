import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class ReconciliationMetrics {
  public readonly registry: Registry;
  public readonly operationCounter: Counter<'operation' | 'outcome'>;
  public readonly discrepancyCounter: Counter<'type' | 'status'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.operationCounter = new Counter({
      help: 'Reconciliation operations by outcome',
      labelNames: ['operation', 'outcome'],
      name: 'reconciliation_operations_total',
      registers: [this.registry]
    });

    this.discrepancyCounter = new Counter({
      help: 'Reconciliation discrepancies by type and status',
      labelNames: ['type', 'status'],
      name: 'reconciliation_discrepancies_total',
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
