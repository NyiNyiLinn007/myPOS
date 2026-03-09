import type { NotificationsPrincipal } from '../../src/domain/models';

export const testPrincipal: NotificationsPrincipal = {
  roles: ['tenant_admin', 'service'],
  scopes: ['notifications:write', 'notifications:read'],
  sub: 'user-1',
  tenantId: '11111111-1111-1111-1111-111111111111',
  tokenType: 'user'
};
