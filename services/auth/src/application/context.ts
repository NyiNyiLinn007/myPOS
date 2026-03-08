import type { AppConfig } from '../config/env';
import type { AccessTokenService } from '../infra/access-token-service';
import type { PgDatabase } from '../infra/database';
import type { AuthMetrics } from '../infra/metrics';
import type { OpaqueTokenService } from '../infra/opaque-token-service';
import type { PasswordService } from '../infra/password-service';
import type {
  AuditLogRepository,
  OAuthClientRepository,
  OutboxRepository,
  RefreshTokenRepository,
  TenantRepository,
  UserRepository
} from '../infra/repositories/contracts';

export interface RequestMetadata {
  ipAddress: string | null;
  userAgent: string | null;
}

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: AuthMetrics;
  accessTokenService: AccessTokenService;
  opaqueTokenService: OpaqueTokenService;
  passwordService: PasswordService;
  repositories: {
    auditLogs: AuditLogRepository;
    oauthClients: OAuthClientRepository;
    outbox: OutboxRepository;
    refreshTokens: RefreshTokenRepository;
    tenants: TenantRepository;
    users: UserRepository;
  };
}
