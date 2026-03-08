import type { AppConfig } from '../config/env';
import type { CatalogPrincipal } from '../domain/models';
import type { PgDatabase } from '../infra/database';
import type { CatalogMetrics } from '../infra/metrics';
import type { TokenVerifier } from '../infra/token-verifier';
import type {
  CatalogRepository,
  InventoryRepository,
  OutboxRepository
} from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: CatalogMetrics;
  tokenVerifier: TokenVerifier;
  repositories: {
    catalog: CatalogRepository;
    inventory: InventoryRepository;
    outbox: OutboxRepository;
  };
}

export const actorTypeFromPrincipal = (principal: CatalogPrincipal): 'user' | 'service' =>
  principal.tokenType === 'service' ? 'service' : 'user';
