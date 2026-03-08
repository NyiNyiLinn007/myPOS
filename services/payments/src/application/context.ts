import type { AppConfig } from '../config/env';
import type { PaymentsPrincipal } from '../domain/models';
import type { PgDatabase } from '../infra/database';
import type { PaymentsMetrics } from '../infra/metrics';
import type { PaymentProviderFactory } from '../infra/providers/provider-factory';
import type { TokenVerifier } from '../infra/token-verifier';
import type {
  AuditLogRepository,
  OutboxRepository,
  PaymentsRepository
} from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: PaymentsMetrics;
  providerFactory: PaymentProviderFactory;
  tokenVerifier: TokenVerifier;
  repositories: {
    payments: PaymentsRepository;
    auditLogs: AuditLogRepository;
    outbox: OutboxRepository;
  };
}

export const actorTypeFromPrincipal = (principal: PaymentsPrincipal): 'user' | 'service' =>
  principal.tokenType === 'service' ? 'service' : 'user';
