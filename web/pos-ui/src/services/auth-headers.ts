export interface DevAuthConfig {
  bearerToken: string | null;
  roles: string[];
  scopes: string[];
  sub: string;
  tenantId: string;
  tokenType: 'user' | 'service';
}

const splitList = (value: string | undefined, fallback: string[]): string[] =>
  value
    ? value.split(',').map((entry) => entry.trim()).filter(Boolean)
    : fallback;

export const readDevAuthConfig = (env: ImportMetaEnv): DevAuthConfig => ({
  bearerToken: null,
  roles: splitList(env.VITE_DEV_ROLES, ['tenant_admin', 'cashier']),
  scopes: splitList(env.VITE_DEV_SCOPES, ['catalog:read', 'orders:write', 'payments:write']),
  sub: env.VITE_DEV_SUB ?? 'cashier.demo',
  tenantId: env.VITE_DEV_TENANT_ID ?? '11111111-1111-1111-1111-111111111111',
  tokenType: env.VITE_DEV_TOKEN_TYPE ?? 'user'
});

export const buildAuthHeaders = (config: DevAuthConfig): Record<string, string> =>
  config.bearerToken
    ? {
        authorization: `Bearer ${config.bearerToken}`
      }
    : {
        'x-dev-roles': config.roles.join(','),
        'x-dev-scopes': config.scopes.join(','),
        'x-dev-sub': config.sub,
        'x-dev-tenant-id': config.tenantId,
        'x-dev-token-type': config.tokenType
      };
