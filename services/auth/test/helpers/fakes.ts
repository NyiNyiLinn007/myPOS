import { randomUUID } from 'crypto';

import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../src/application/context';
import { AccessTokenService } from '../../src/infra/access-token-service';
import { AuthMetrics } from '../../src/infra/metrics';
import { OpaqueTokenService } from '../../src/infra/opaque-token-service';
import { PasswordService } from '../../src/infra/password-service';
import type {
  AuditLogRepository,
  CreateOAuthClientInput,
  CreateRefreshTokenInput,
  CreateTenantInput,
  CreateUserInput,
  OAuthClientRepository,
  OutboxRepository,
  RefreshTokenRepository,
  TenantRepository,
  UserRepository
} from '../../src/infra/repositories/contracts';
import type {
  AuditLogInput,
  OAuthClientRecord,
  OutboxEventInput,
  RefreshTokenRecord,
  RoleName,
  TenantRecord,
  UserProfile,
  UserRecord
} from '../../src/domain/models';
import { createTestConfig } from './base-config';

export class FakeDatabase {
  public async query(): Promise<never> {
    throw new Error('query() is not implemented for unit tests');
  }

  public async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return work({} as PoolClient);
  }

  public async close(): Promise<void> {
    return Promise.resolve();
  }
}

export class InMemoryTenantRepository implements TenantRepository {
  public readonly items = new Map<string, TenantRecord>();

  public async create(input: CreateTenantInput): Promise<TenantRecord> {
    if ([...this.items.values()].some((tenant) => tenant.slug === input.slug)) {
      throw { code: '23505' };
    }

    const tenant: TenantRecord = {
      createdAt: new Date(),
      id: randomUUID(),
      name: input.name,
      slug: input.slug,
      status: 'active',
      updatedAt: new Date()
    };
    this.items.set(tenant.id, tenant);
    return tenant;
  }

  public async findById(id: string): Promise<TenantRecord | null> {
    return this.items.get(id) ?? null;
  }

  public async findBySlug(slug: string): Promise<TenantRecord | null> {
    return [...this.items.values()].find((tenant) => tenant.slug === slug) ?? null;
  }
}

export class InMemoryUserRepository implements UserRepository {
  public readonly items = new Map<string, UserRecord>();
  public readonly roleAssignments = new Map<string, RoleName[]>();
  public readonly tenantMetadata = new Map<string, { name: string; slug: string }>();

  public async create(input: CreateUserInput): Promise<UserRecord> {
    if (
      [...this.items.values()].some(
        (user) => user.tenantId === input.tenantId && user.email === input.email
      )
    ) {
      throw { code: '23505' };
    }

    const user: UserRecord = {
      createdAt: new Date(),
      email: input.email,
      familyName: input.familyName,
      givenName: input.givenName,
      id: randomUUID(),
      lastLoginAt: null,
      passwordHash: input.passwordHash,
      status: 'active',
      tenantId: input.tenantId,
      updatedAt: new Date()
    };
    this.items.set(user.id, user);
    this.roleAssignments.set(user.id, []);
    return user;
  }

  public async findByEmail(tenantId: string, email: string): Promise<UserRecord | null> {
    return (
      [...this.items.values()].find(
        (user) => user.tenantId === tenantId && user.email === email
      ) ?? null
    );
  }

  public async findById(id: string): Promise<UserRecord | null> {
    return this.items.get(id) ?? null;
  }

  public async getProfile(id: string): Promise<UserProfile | null> {
    const user = this.items.get(id);
    if (!user) {
      return null;
    }

    const tenant = this.tenantMetadata.get(user.tenantId) ?? {
      name: 'Tenant',
      slug: 'tenant'
    };

    return {
      email: user.email,
      familyName: user.familyName,
      givenName: user.givenName,
      id: user.id,
      roles: this.roleAssignments.get(user.id) ?? [],
      status: user.status,
      tenantId: user.tenantId,
      tenantName: tenant.name,
      tenantSlug: tenant.slug
    };
  }

  public async listRoles(userId: string): Promise<RoleName[]> {
    return this.roleAssignments.get(userId) ?? [];
  }

  public async assignRoles(
    userId: string,
    _tenantId: string,
    roles: RoleName[]
  ): Promise<RoleName[]> {
    const deduplicated = [...new Set(roles)];
    this.roleAssignments.set(userId, deduplicated);
    return deduplicated;
  }

  public async touchLastLogin(userId: string): Promise<void> {
    const user = this.items.get(userId);
    if (user) {
      user.lastLoginAt = new Date();
    }
  }
}

export class InMemoryOAuthClientRepository implements OAuthClientRepository {
  public readonly items = new Map<string, OAuthClientRecord>();

  public async create(input: CreateOAuthClientInput): Promise<OAuthClientRecord> {
    const record: OAuthClientRecord = {
      clientId: input.clientId,
      clientSecretHash: input.clientSecretHash,
      createdAt: new Date(),
      id: randomUUID(),
      scopes: input.scopes,
      status: 'active',
      tenantId: input.tenantId,
      updatedAt: new Date()
    };
    this.items.set(record.clientId, record);
    return record;
  }

  public async findByClientId(clientId: string): Promise<OAuthClientRecord | null> {
    return this.items.get(clientId) ?? null;
  }
}

export class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  public readonly items = new Map<string, RefreshTokenRecord>();

  public async create(input: CreateRefreshTokenInput): Promise<RefreshTokenRecord> {
    const record: RefreshTokenRecord = {
      createdAt: new Date(),
      expiresAt: input.expiresAt,
      familyId: input.familyId,
      id: randomUUID(),
      ipAddress: input.ipAddress ?? null,
      replacedByTokenId: null,
      revocationReason: null,
      revokedAt: null,
      sessionId: input.sessionId,
      tenantId: input.tenantId,
      tokenHash: input.tokenHash,
      usedAt: null,
      userAgent: input.userAgent ?? null,
      userId: input.userId
    };
    this.items.set(record.id, record);
    return record;
  }

  public async findByFingerprintForUpdate(fingerprint: string): Promise<RefreshTokenRecord | null> {
    return [...this.items.values()].find((record) => record.tokenHash === fingerprint) ?? null;
  }

  public async markUsed(tokenId: string, replacedByTokenId: string): Promise<void> {
    const token = this.items.get(tokenId);
    if (token) {
      token.usedAt = new Date();
      token.replacedByTokenId = replacedByTokenId;
    }
  }

  public async revokeFamily(familyId: string, reason: string): Promise<void> {
    for (const token of this.items.values()) {
      if (token.familyId === familyId) {
        token.revocationReason = reason;
        token.revokedAt = new Date();
      }
    }
  }
}

export class InMemoryAuditLogRepository implements AuditLogRepository {
  public readonly items: AuditLogInput[] = [];

  public async append(input: AuditLogInput): Promise<void> {
    this.items.push(input);
  }
}

export class InMemoryOutboxRepository implements OutboxRepository {
  public readonly items: OutboxEventInput[] = [];

  public async enqueue(input: OutboxEventInput): Promise<void> {
    this.items.push(input);
  }
}

export interface UnitTestContext {
  context: ApplicationContext;
  database: FakeDatabase;
  tenants: InMemoryTenantRepository;
  users: InMemoryUserRepository;
  oauthClients: InMemoryOAuthClientRepository;
  refreshTokens: InMemoryRefreshTokenRepository;
  auditLogs: InMemoryAuditLogRepository;
  outbox: InMemoryOutboxRepository;
  passwordService: PasswordService;
}

export const createUnitTestContext = (): UnitTestContext => {
  const config = createTestConfig();
  const database = new FakeDatabase();
  const tenants = new InMemoryTenantRepository();
  const users = new InMemoryUserRepository();
  const oauthClients = new InMemoryOAuthClientRepository();
  const refreshTokens = new InMemoryRefreshTokenRepository();
  const auditLogs = new InMemoryAuditLogRepository();
  const outbox = new InMemoryOutboxRepository();
  const passwordService = new PasswordService();

  const context: ApplicationContext = {
    accessTokenService: new AccessTokenService(config),
    config,
    database: database as unknown as ApplicationContext['database'],
    metrics: new AuthMetrics(),
    opaqueTokenService: new OpaqueTokenService(config.tokenHashSecret),
    passwordService,
    repositories: {
      auditLogs,
      oauthClients,
      outbox,
      refreshTokens,
      tenants,
      users
    }
  };

  return {
    auditLogs,
    context,
    database,
    oauthClients,
    outbox,
    passwordService,
    refreshTokens,
    tenants,
    users
  };
};
