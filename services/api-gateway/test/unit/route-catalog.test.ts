import { describe, expect, it } from 'vitest';

import { resolveRoute, routeCatalog } from '../../src/application/route-catalog';

describe('routeCatalog', () => {
  it('contains the expected upstream route count', () => {
    expect(routeCatalog).toHaveLength(16);
  });

  it('resolves the most specific path prefix first', () => {
    expect(resolveRoute('/api/v1/tenants/bootstrap/initial-admin')).toMatchObject({
      pathPrefix: '/api/v1/tenants/bootstrap',
      service: 'auth'
    });
  });

  it('does not match unrelated prefixes', () => {
    expect(resolveRoute('/api/v1/orders-archive')).toBeNull();
    expect(resolveRoute('/api/v1/unknown')).toBeNull();
  });
});
