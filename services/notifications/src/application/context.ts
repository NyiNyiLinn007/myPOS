import type { AppConfig } from '../config/env';
import type { NotificationsPrincipal } from '../domain/models';
import type { PgDatabase } from '../infra/database';
import type { NotificationsMetrics } from '../infra/metrics';
import type { NotificationDispatcher } from '../infra/notification-dispatcher';
import type { SecretCipher } from '../infra/secret-cipher';
import type { TokenVerifier } from '../infra/token-verifier';
import type {
  AuditLogRepository,
  NotificationsRepository,
  OutboxRepository
} from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: NotificationsMetrics;
  dispatcher: NotificationDispatcher;
  secretCipher: SecretCipher;
  tokenVerifier: TokenVerifier;
  repositories: {
    notifications: NotificationsRepository;
    auditLogs: AuditLogRepository;
    outbox: OutboxRepository;
  };
}

export const actorTypeFromPrincipal = (principal: NotificationsPrincipal): 'user' | 'service' =>
  principal.tokenType === 'service' ? 'service' : 'user';
