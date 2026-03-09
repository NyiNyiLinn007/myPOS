import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class NotificationsMetrics {
  public readonly registry: Registry;
  public readonly eventCounter: Counter<'event_type' | 'outcome'>;
  public readonly deliveryCounter: Counter<'event_type' | 'outcome'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.eventCounter = new Counter({
      help: 'Notification events received by type and outcome',
      labelNames: ['event_type', 'outcome'],
      name: 'notifications_events_total',
      registers: [this.registry]
    });

    this.deliveryCounter = new Counter({
      help: 'Notification delivery outcomes by event type',
      labelNames: ['event_type', 'outcome'],
      name: 'notifications_deliveries_total',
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
