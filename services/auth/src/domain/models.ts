export const supportedRoleNames = [
  'tenant_admin',
  'store_manager',
  'cashier',
  'auditor',
  'service'
] as const;

export type RoleName = (typeof supportedRoleNames)[number];

export type ActorType = 'user' | 'service' | 'system' | 'anonymous';

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended';
  createdAt: Date;
  updatedAt: Date;
}

export interface UserRecord {
  id: string;
  tenantId: string;
  email: string;
  givenName: string;
  familyName: string;
  passwordHash: string;
  status: 'active' | 'disabled';
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserProfile {
  id: string;
  tenantId: string;
  tenantSlug: string;
  tenantName: string;
  email: string;
  givenName: string;
  familyName: string;
  status: 'active' | 'disabled';
  roles: RoleName[];
}

export interface OAuthClientRecord {
  id: string;
  tenantId: string;
  clientId: string;
  clientSecretHash: string;
  scopes: string[];
  status: 'active' | 'disabled';
  createdAt: Date;
  updatedAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  tenantId: string;
  userId: string;
  sessionId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
  usedAt: Date | null;
  revokedAt: Date | null;
  replacedByTokenId: string | null;
  revocationReason: string | null;
  userAgent: string | null;
  ipAddress: string | null;
}

export interface AuthPrincipal {
  sub: string;
  tenantId: string;
  roles: RoleName[];
  scopes: string[];
  tokenType: 'user' | 'service';
  email?: string;
  sessionId?: string;
  clientId?: string;
}

export interface AuditLogInput {
  tenantId: string | null;
  aggregateType: string;
  aggregateId: string | null;
  actorType: ActorType;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface OutboxEventInput {
  topic: string;
  eventKey: string;
  payload: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

export const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export const normalizeRoleNames = (roles: string[]): RoleName[] => {
  const uniqueRoles = [...new Set(roles.map((role) => role.trim().toLowerCase()))];
  return uniqueRoles.filter((role): role is RoleName =>
    supportedRoleNames.includes(role as RoleName)
  );
};
