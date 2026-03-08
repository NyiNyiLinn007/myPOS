import type { AppConfig } from '../config/env';
import type { OrdersPrincipal } from '../domain/models';
import type { PgDatabase } from '../infra/database';
import type { OrdersMetrics } from '../infra/metrics';
import type { TokenVerifier } from '../infra/token-verifier';
import type { OrdersRepository, OutboxRepository } from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: OrdersMetrics;
  tokenVerifier: TokenVerifier;
  repositories: {
    orders: OrdersRepository;
    outbox: OutboxRepository;
  };
}

export const actorTypeFromPrincipal = (principal: OrdersPrincipal): 'user' | 'service' =>
  principal.tokenType === 'service' ? 'service' : 'user';
