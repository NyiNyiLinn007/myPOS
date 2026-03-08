import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client';

export class AuthMetrics {
  public readonly registry: Registry;
  public readonly registrationCounter: Counter<'outcome'>;
  public readonly tokenCounter: Counter<'grant_type' | 'outcome'>;
  public readonly loginCounter: Counter<'outcome'>;
  public readonly requestHistogram: Histogram<'method' | 'route' | 'status_code'>;

  public constructor() {
    this.registry = new Registry();
    collectDefaultMetrics({ register: this.registry });

    this.registrationCounter = new Counter({
      help: 'Total registration attempts',
      labelNames: ['outcome'],
      name: 'auth_registrations_total',
      registers: [this.registry]
    });

    this.tokenCounter = new Counter({
      help: 'Token issuance attempts by grant type',
      labelNames: ['grant_type', 'outcome'],
      name: 'auth_token_issuance_total',
      registers: [this.registry]
    });

    this.loginCounter = new Counter({
      help: 'Password login attempts',
      labelNames: ['outcome'],
      name: 'auth_password_grants_total',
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
