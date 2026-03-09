import type { PoolClient } from 'pg';

import type {
  CommandAuditInput,
  CommandAuditRecord,
  EdgeClientRecord,
  EdgeSessionContext,
  EdgeSessionRecord
} from '../../domain/models';

export interface UpsertEdgeClientInput {
  workstationId: string;
  clientName: string;
  allowedOrigins: string[];
  scopes: string[];
  tokenHash: string;
}

export interface CreateEdgeSessionInput {
  clientId: string;
  sessionHash: string;
  expiresAt: Date;
}

export interface EdgeConnectorRepository {
  upsertClient(input: UpsertEdgeClientInput, client: PoolClient): Promise<EdgeClientRecord>;
  getClientByTokenHash(tokenHash: string, client?: PoolClient): Promise<EdgeClientRecord | null>;
  getClientById(clientId: string, client?: PoolClient): Promise<EdgeClientRecord | null>;
  touchClientLastUsed(clientId: string, usedAt: Date, client?: PoolClient): Promise<void>;
  createSession(input: CreateEdgeSessionInput, client: PoolClient): Promise<EdgeSessionRecord>;
  getActiveSessionByHash(
    sessionHash: string,
    client?: PoolClient
  ): Promise<EdgeSessionContext | null>;
  touchSessionLastUsed(sessionId: string, usedAt: Date, client?: PoolClient): Promise<void>;
  listCommandAudit(limit: number, clientId?: string | undefined, client?: PoolClient): Promise<CommandAuditRecord[]>;
}

export interface CommandAuditRepository {
  append(input: CommandAuditInput, client?: PoolClient): Promise<CommandAuditRecord>;
}
