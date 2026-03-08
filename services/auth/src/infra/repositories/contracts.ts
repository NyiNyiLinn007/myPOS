import type { PoolClient } from 'pg';

import type {
  AuditLogInput,
  OAuthClientRecord,
  OutboxEventInput,
  RefreshTokenRecord,
  RoleName,
  TenantRecord,
  UserProfile,
  UserRecord
} from '../../domain/models';

export interface CreateTenantInput {
  slug: string;
  name: string;
}

export interface CreateUserInput {
  tenantId: string;
  email: string;
  givenName: string;
  familyName: string;
  passwordHash: string;
}

export interface CreateOAuthClientInput {
  tenantId: string;
  clientId: string;
  clientSecretHash: string;
  scopes: string[];
}

export interface CreateRefreshTokenInput {
  tenantId: string;
  userId: string;
  sessionId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent: string | null;
  ipAddress: string | null;
}

export interface TenantRepository {
  create(input: CreateTenantInput, client?: PoolClient): Promise<TenantRecord>;
  findById(id: string, client?: PoolClient): Promise<TenantRecord | null>;
  findBySlug(slug: string, client?: PoolClient): Promise<TenantRecord | null>;
}

export interface UserRepository {
  create(input: CreateUserInput, client?: PoolClient): Promise<UserRecord>;
  findByEmail(tenantId: string, email: string, client?: PoolClient): Promise<UserRecord | null>;
  findById(id: string, client?: PoolClient): Promise<UserRecord | null>;
  getProfile(id: string, client?: PoolClient): Promise<UserProfile | null>;
  listRoles(userId: string, client?: PoolClient): Promise<RoleName[]>;
  assignRoles(
    userId: string,
    tenantId: string,
    roles: RoleName[],
    grantedBy: string | null,
    client?: PoolClient
  ): Promise<RoleName[]>;
  touchLastLogin(userId: string, client?: PoolClient): Promise<void>;
}

export interface OAuthClientRepository {
  create(input: CreateOAuthClientInput, client?: PoolClient): Promise<OAuthClientRecord>;
  findByClientId(clientId: string, client?: PoolClient): Promise<OAuthClientRecord | null>;
}

export interface RefreshTokenRepository {
  create(input: CreateRefreshTokenInput, client?: PoolClient): Promise<RefreshTokenRecord>;
  findByFingerprintForUpdate(
    fingerprint: string,
    client: PoolClient
  ): Promise<RefreshTokenRecord | null>;
  markUsed(tokenId: string, replacedByTokenId: string, client: PoolClient): Promise<void>;
  revokeFamily(familyId: string, reason: string, client: PoolClient): Promise<void>;
}

export interface AuditLogRepository {
  append(input: AuditLogInput, client?: PoolClient): Promise<void>;
}

export interface OutboxRepository {
  enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void>;
}
