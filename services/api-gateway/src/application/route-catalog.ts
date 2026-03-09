import type { RouteDefinition } from '../domain/models';

export const routeCatalog: RouteDefinition[] = [
  {
    authRequired: false,
    description: 'Tenant bootstrap and initial admin creation',
    pathPrefix: '/api/v1/tenants/bootstrap',
    service: 'auth'
  },
  {
    authRequired: false,
    description: 'OAuth token issuance',
    pathPrefix: '/api/v1/oauth/token',
    service: 'auth'
  },
  {
    authRequired: false,
    description: 'OIDC discovery and userinfo routes',
    pathPrefix: '/api/v1/oidc',
    service: 'auth'
  },
  {
    authRequired: true,
    description: 'Auth and user management APIs',
    pathPrefix: '/api/v1/auth',
    service: 'auth'
  },
  {
    authRequired: true,
    description: 'Current-user and user administration APIs',
    pathPrefix: '/api/v1/users',
    service: 'auth'
  },
  {
    authRequired: true,
    description: 'Auth admin APIs',
    pathPrefix: '/api/v1/admin',
    service: 'auth'
  },
  {
    authRequired: true,
    description: 'Catalog and price management APIs',
    pathPrefix: '/api/v1/catalog',
    service: 'catalog'
  },
  {
    authRequired: true,
    description: 'Inventory reservation and adjustment APIs',
    pathPrefix: '/api/v1/inventory',
    service: 'catalog'
  },
  {
    authRequired: true,
    description: 'Orders and transaction APIs',
    pathPrefix: '/api/v1/orders',
    service: 'orders'
  },
  {
    authRequired: true,
    description: 'Payment orchestration APIs',
    pathPrefix: '/api/v1/payments',
    service: 'payments'
  },
  {
    authRequired: true,
    description: 'Reconciliation and settlement APIs',
    pathPrefix: '/api/v1/reconciliation',
    service: 'reconciliation'
  },
  {
    authRequired: true,
    description: 'Reporting APIs',
    pathPrefix: '/api/v1/reports',
    service: 'reconciliation'
  },
  {
    authRequired: true,
    description: 'Notification subscription APIs',
    pathPrefix: '/api/v1/subscriptions',
    service: 'notifications'
  },
  {
    authRequired: true,
    description: 'Notification delivery APIs',
    pathPrefix: '/api/v1/deliveries',
    service: 'notifications'
  },
  {
    authRequired: true,
    description: 'Notification event receipt APIs',
    pathPrefix: '/api/v1/event-receipts',
    service: 'notifications'
  },
  {
    authRequired: true,
    description: 'Internal event ingress',
    pathPrefix: '/api/v1/internal/events',
    service: 'notifications'
  }
];

export const resolveRoute = (pathname: string): RouteDefinition | null =>
  [...routeCatalog]
    .sort((left, right) => right.pathPrefix.length - left.pathPrefix.length)
    .find(
      (route) =>
        pathname === route.pathPrefix ||
        pathname.startsWith(`${route.pathPrefix}/`)
    ) ?? null;
