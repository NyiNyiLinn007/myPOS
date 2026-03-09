import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class EdgeConnectorMetrics {
  public readonly registry: Registry;
  public readonly rpcCounter: Counter<'method' | 'outcome'>;
  public readonly scannerEventCounter: Counter<'device_id' | 'symbology'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.rpcCounter = new Counter({
      help: 'JSON-RPC edge connector method outcomes',
      labelNames: ['method', 'outcome'],
      name: 'edge_connector_rpc_requests_total',
      registers: [this.registry]
    });

    this.scannerEventCounter = new Counter({
      help: 'Scanner events emitted by the edge connector',
      labelNames: ['device_id', 'symbology'],
      name: 'edge_connector_scanner_events_total',
      registers: [this.registry]
    });

    this.requestHistogram = new Histogram({
      buckets: [0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 1],
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status_code'],
      name: 'http_request_duration_seconds',
      registers: [this.registry]
    });
  }
}
