import type { AppConfig } from '../config/env';
import type { ReconciliationPrincipal } from '../domain/models';
import type { PgDatabase } from '../infra/database';
import type { ReconciliationMetrics } from '../infra/metrics';
import type { TokenVerifier } from '../infra/token-verifier';
import type {
  AuditLogRepository,
  OutboxRepository,
  ReconciliationRepository
} from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: ReconciliationMetrics;
  tokenVerifier: TokenVerifier;
  repositories: {
    reconciliation: ReconciliationRepository;
    auditLogs: AuditLogRepository;
    outbox: OutboxRepository;
  };
}

export const actorTypeFromPrincipal = (principal: ReconciliationPrincipal): 'user' | 'service' =>
  principal.tokenType === 'service' ? 'service' : 'user';
