import type { AppConfig } from '../config/env';
import type { PgDatabase } from '../infra/database';
import type { SimulatorMetrics } from '../infra/metrics';
import type {
  AuditLogRepository,
  OutboxRepository,
  SimulatorRepository
} from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: SimulatorMetrics;
  repositories: {
    simulator: SimulatorRepository;
    auditLogs: AuditLogRepository;
    outbox: OutboxRepository;
  };
}
