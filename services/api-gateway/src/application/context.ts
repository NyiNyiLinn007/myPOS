import type { AppConfig } from '../config/env';
import type { GatewayPrincipal, RouteDefinition } from '../domain/models';
import type { PgDatabase } from '../infra/database';
import type { HttpClient } from '../infra/http-client';
import type { GatewayMetrics } from '../infra/metrics';
import type { TokenVerifier } from '../infra/token-verifier';
import type { GatewayAuditRepository } from '../infra/repositories/contracts';

export interface ApplicationContext {
  config: AppConfig;
  database: PgDatabase;
  metrics: GatewayMetrics;
  httpClient: HttpClient;
  tokenVerifier: TokenVerifier;
  routeCatalog: RouteDefinition[];
  repositories: {
    gatewayAudit: GatewayAuditRepository;
  };
}

export const actorTypeFromPrincipal = (principal: GatewayPrincipal): 'user' | 'service' =>
  principal.tokenType === 'service' ? 'service' : 'user';
