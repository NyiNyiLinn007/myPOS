import type { DeviceRegistry } from '../../drivers/registry';
import type { AppConfig } from '../config/env';
import type { PgDatabase } from '../infra/database';
import type { EdgeConnectorMetrics } from '../infra/metrics';
import type { LocalTokenService } from '../infra/local-token-service';
import type {
  CommandAuditRepository,
  EdgeConnectorRepository
} from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: EdgeConnectorMetrics;
  tokenService: LocalTokenService;
  deviceRegistry: DeviceRegistry;
  repositories: {
    edgeConnector: EdgeConnectorRepository;
    commandAudit: CommandAuditRepository;
  };
}
