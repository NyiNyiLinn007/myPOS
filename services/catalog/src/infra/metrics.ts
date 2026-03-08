import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class CatalogMetrics {
  public readonly registry: Registry;
  public readonly productCounter: Counter<'outcome'>;
  public readonly inventoryCounter: Counter<'operation' | 'outcome'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.productCounter = new Counter({
      help: 'Product creation attempts',
      labelNames: ['outcome'],
      name: 'catalog_products_total',
      registers: [this.registry]
    });

    this.inventoryCounter = new Counter({
      help: 'Inventory operations by outcome',
      labelNames: ['operation', 'outcome'],
      name: 'inventory_operations_total',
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
