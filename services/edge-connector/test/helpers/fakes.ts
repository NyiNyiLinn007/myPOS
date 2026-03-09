import { randomUUID } from 'crypto';

import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../app/application/context';
import type {
  CommandAuditInput,
  CommandAuditRecord,
  EdgeClientRecord,
  EdgeSessionContext,
  EdgeSessionRecord
} from '../../app/domain/models';
import { AuditChecksumService } from '../../app/infra/audit-checksum-service';
import { PgDatabase } from '../../app/infra/database';
import { LocalTokenService } from '../../app/infra/local-token-service';
import { EdgeConnectorMetrics } from '../../app/infra/metrics';
import type {
  CommandAuditRepository,
  CreateEdgeSessionInput,
  EdgeConnectorRepository,
  UpsertEdgeClientInput
} from '../../app/infra/repositories/contracts';
import { createDeviceRegistry } from '../../drivers/registry';

import { createTestConfig } from './base-config';

export class FakeDatabase {
  public async query(): Promise<never> {
    throw new Error('query() is not implemented in unit tests');
  }

  public async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return work({} as PoolClient);
  }

  public async close(): Promise<void> {
    return Promise.resolve();
  }
}

export class InMemoryCommandAuditRepository implements CommandAuditRepository {
  public readonly items: CommandAuditRecord[] = [];
  private readonly checksums = new AuditChecksumService();

  public async append(input: CommandAuditInput): Promise<CommandAuditRecord> {
    const occurredAt = new Date();
    const previousChecksum = this.items.at(-1)?.checksum ?? null;
    const item: CommandAuditRecord = {
      checksum: this.checksums.compute(input, previousChecksum, occurredAt),
      clientId: input.clientId,
      commandName: input.commandName,
      deviceId: input.deviceId,
      deviceType: input.deviceType,
      errorCode: input.errorCode,
      eventId: randomUUID(),
      occurredAt,
      previousChecksum,
      requestPayload: structuredClone(input.requestPayload),
      responsePayload: input.responsePayload ? structuredClone(input.responsePayload) : null,
      sessionId: input.sessionId,
      status: input.status
    };

    this.items.push(item);
    return structuredClone(item);
  }
}

export class InMemoryEdgeConnectorRepository implements EdgeConnectorRepository {
  public readonly clients = new Map<string, EdgeClientRecord>();
  public readonly sessions = new Map<string, EdgeSessionRecord>();

  public constructor(private readonly auditRepository: InMemoryCommandAuditRepository) {}

  public async upsertClient(input: UpsertEdgeClientInput): Promise<EdgeClientRecord> {
    const existing = [...this.clients.values()].find(
      (client) =>
        client.workstationId === input.workstationId &&
        client.clientName === input.clientName
    );
    const now = new Date();
    const clientRecord: EdgeClientRecord = existing
      ? {
          ...existing,
          allowedOrigins: [...input.allowedOrigins],
          lastUsedAt: null,
          scopes: [...input.scopes],
          tokenHash: input.tokenHash,
          updatedAt: now
        }
      : {
          allowedOrigins: [...input.allowedOrigins],
          clientName: input.clientName,
          createdAt: now,
          id: randomUUID(),
          lastUsedAt: null,
          scopes: [...input.scopes],
          tokenHash: input.tokenHash,
          updatedAt: now,
          workstationId: input.workstationId
        };

    this.clients.set(clientRecord.id, structuredClone(clientRecord));
    return structuredClone(clientRecord);
  }

  public async getClientByTokenHash(tokenHash: string): Promise<EdgeClientRecord | null> {
    const client = [...this.clients.values()].find((candidate) => candidate.tokenHash === tokenHash);
    return client ? structuredClone(client) : null;
  }

  public async getClientById(clientId: string): Promise<EdgeClientRecord | null> {
    const client = this.clients.get(clientId);
    return client ? structuredClone(client) : null;
  }

  public async touchClientLastUsed(clientId: string, usedAt: Date): Promise<void> {
    const client = this.clients.get(clientId);

    if (client) {
      client.lastUsedAt = new Date(usedAt);
      client.updatedAt = new Date();
    }
  }

  public async createSession(input: CreateEdgeSessionInput): Promise<EdgeSessionRecord> {
    const session: EdgeSessionRecord = {
      clientId: input.clientId,
      createdAt: new Date(),
      expiresAt: new Date(input.expiresAt),
      id: randomUUID(),
      lastUsedAt: null,
      revokedAt: null,
      sessionHash: input.sessionHash
    };

    this.sessions.set(session.id, structuredClone(session));
    return structuredClone(session);
  }

  public async getActiveSessionByHash(sessionHash: string): Promise<EdgeSessionContext | null> {
    const session = [...this.sessions.values()].find(
      (candidate) =>
        candidate.sessionHash === sessionHash &&
        candidate.revokedAt === null &&
        candidate.expiresAt > new Date()
    );

    if (!session) {
      return null;
    }

    const client = this.clients.get(session.clientId);

    if (!client) {
      return null;
    }

    return {
      client: structuredClone(client),
      session: structuredClone(session)
    };
  }

  public async touchSessionLastUsed(sessionId: string, usedAt: Date): Promise<void> {
    const session = this.sessions.get(sessionId);

    if (session) {
      session.lastUsedAt = new Date(usedAt);
    }
  }

  public async listCommandAudit(limit: number, clientId?: string | undefined): Promise<CommandAuditRecord[]> {
    return this.auditRepository.items
      .filter((item) => (clientId ? item.clientId === clientId : true))
      .slice(-limit)
      .reverse()
      .map((item) => structuredClone(item));
  }
}

export interface EdgeUnitTestContext {
  context: ApplicationContext;
  edgeConnector: InMemoryEdgeConnectorRepository;
  commandAudit: InMemoryCommandAuditRepository;
}

export const createUnitTestContext = (
  overrides: Partial<ReturnType<typeof createTestConfig>> = {}
): EdgeUnitTestContext => {
  const config = createTestConfig(overrides);
  const commandAudit = new InMemoryCommandAuditRepository();
  const edgeConnector = new InMemoryEdgeConnectorRepository(commandAudit);

  return {
    commandAudit,
    context: {
      config,
      database: new FakeDatabase() as unknown as PgDatabase,
      deviceRegistry: createDeviceRegistry(),
      metrics: new EdgeConnectorMetrics(),
      repositories: {
        commandAudit,
        edgeConnector
      },
      tokenService: new LocalTokenService(config)
    },
    edgeConnector
  };
};
