import type { PoolClient } from 'pg';

import type { GatewayAuditInput, GatewayAuditRecord } from '../../domain/models';

export interface GatewayAuditRepository {
  append(input: GatewayAuditInput, client?: PoolClient): Promise<GatewayAuditRecord>;
  listRecent(limit: number, client?: PoolClient): Promise<GatewayAuditRecord[]>;
}
