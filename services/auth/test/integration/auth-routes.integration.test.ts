import { describe, beforeAll, afterAll, beforeEach, expect, it } from 'vitest';

import { buildApp, createApplicationContext } from '../../src/app';
import { PasswordService } from '../../src/infra/password-service';
import { resetDatabase, startIntegrationHarness, type IntegrationHarness } from '../helpers/postgres-test-container';

describe('auth service integration', () => {
  let harness: IntegrationHarness | undefined;
  let skipReason: string | undefined;

  beforeAll(async () => {
    try {
      harness = await startIntegrationHarness();
    } catch (error) {
      skipReason = error instanceof Error ? error.message : 'Container runtime unavailable';
    }
  }, 120_000);

  afterAll(async () => {
    if (harness) {
      await harness.stop();
    }
  });

  beforeEach(async () => {
    if (harness) {
      await resetDatabase(harness.pool);
    }
  });

  it('bootstraps a tenant and writes audit and outbox rows', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    const response = await app.inject({
      method: 'POST',
      payload: {
        adminEmail: 'admin@example.com',
        adminPassword: 'correct horse battery staple',
        familyName: 'Admin',
        givenName: 'Store',
        tenantName: 'Demo Store',
        tenantSlug: 'demo-store'
      },
      url: '/api/v1/tenants/bootstrap'
    });

    expect(response.statusCode).toBe(201);
    expect((await harness.pool.query('SELECT COUNT(*)::INT AS count FROM audit_log')).rows[0]?.count).toBe(1);
    expect((await harness.pool.query('SELECT COUNT(*)::INT AS count FROM outbox_events')).rows[0]?.count).toBe(2);

    await app.close();
    await context.database.close();
  });

  it('issues and rotates tokens across HTTP endpoints', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);

    await app.inject({
      method: 'POST',
      payload: {
        adminEmail: 'admin@example.com',
        adminPassword: 'correct horse battery staple',
        familyName: 'Admin',
        givenName: 'Store',
        tenantName: 'Demo Store',
        tenantSlug: 'demo-store'
      },
      url: '/api/v1/tenants/bootstrap'
    });

    const tokenResponse = await app.inject({
      method: 'POST',
      payload: {
        grant_type: 'password',
        password: 'correct horse battery staple',
        tenant_slug: 'demo-store',
        username: 'admin@example.com'
      },
      url: '/api/v1/oauth/token'
    });

    expect(tokenResponse.statusCode).toBe(200);
    const tokenBody = tokenResponse.json<{ access_token: string; refresh_token: string }>();
    expect(tokenBody.access_token).toBeTruthy();
    expect(tokenBody.refresh_token).toBeTruthy();

    const meResponse = await app.inject({
      headers: {
        authorization: `Bearer ${tokenBody.access_token}`
      },
      method: 'GET',
      url: '/api/v1/users/me'
    });

    expect(meResponse.statusCode).toBe(200);
    expect(meResponse.json<{ email: string }>().email).toBe('admin@example.com');

    const refreshResponse = await app.inject({
      method: 'POST',
      payload: {
        grant_type: 'refresh_token',
        refresh_token: tokenBody.refresh_token
      },
      url: '/api/v1/oauth/token'
    });

    expect(refreshResponse.statusCode).toBe(200);
    expect(refreshResponse.json<{ refresh_token: string }>().refresh_token).not.toBe(tokenBody.refresh_token);

    await app.close();
    await context.database.close();
  });

  it('issues client credentials tokens for registered oauth clients', async (testContext) => {
    if (!harness) {
      testContext.skip(skipReason ?? 'Container runtime unavailable');
      return;
    }

    const context = createApplicationContext(harness.config);
    const app = await buildApp(context);
    const passwordService = new PasswordService();

    const bootstrapResponse = await app.inject({
      method: 'POST',
      payload: {
        adminEmail: 'admin@example.com',
        adminPassword: 'correct horse battery staple',
        familyName: 'Admin',
        givenName: 'Store',
        tenantName: 'Demo Store',
        tenantSlug: 'demo-store'
      },
      url: '/api/v1/tenants/bootstrap'
    });

    const tenantId = bootstrapResponse.json<{ tenant: { id: string } }>().tenant.id;

    await harness.pool.query(
      `
        INSERT INTO oauth_clients (tenant_id, client_id, client_secret_hash, scopes)
        VALUES ($1, $2, $3, $4::TEXT[])
      `,
      [
        tenantId,
        'edge-connector',
        await passwordService.hash('super-secret-client-value'),
        ['device:control', 'payments:authorize']
      ]
    );

    const tokenResponse = await app.inject({
      method: 'POST',
      payload: {
        client_id: 'edge-connector',
        client_secret: 'super-secret-client-value',
        grant_type: 'client_credentials',
        scope: 'device:control payments:authorize'
      },
      url: '/api/v1/oauth/token'
    });

    expect(tokenResponse.statusCode).toBe(200);
    expect(tokenResponse.json<{ access_token: string }>().access_token).toBeTruthy();

    await app.close();
    await context.database.close();
  });
});
