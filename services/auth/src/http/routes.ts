import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';

import { AssignRolesUseCase } from '../application/assign-roles-use-case';
import { BootstrapTenantUseCase } from '../application/bootstrap-tenant-use-case';
import { ClientCredentialsUseCase } from '../application/client-credentials-use-case';
import { GetCurrentUserUseCase } from '../application/get-current-user-use-case';
import { PasswordGrantUseCase } from '../application/password-grant-use-case';
import { RefreshTokenUseCase } from '../application/refresh-token-use-case';
import { RegisterUserUseCase } from '../application/register-user-use-case';
import type { ApplicationContext } from '../application/context';
import { badRequest, forbidden } from '../domain/errors';
import { createOptionalAuth, createRequireAuth } from './auth-middleware';

const bootstrapTenantSchema = z.object({
  adminEmail: z.string().email(),
  adminPassword: z.string().min(12),
  familyName: z.string().trim().min(1).max(64),
  givenName: z.string().trim().min(1).max(64),
  tenantName: z.string().trim().min(1).max(128),
  tenantSlug: z.string().trim().regex(/^[a-z0-9-]+$/)
});

const registerUserSchema = z.object({
  email: z.string().email(),
  familyName: z.string().trim().min(1).max(64),
  givenName: z.string().trim().min(1).max(64),
  password: z.string().min(12),
  roles: z.array(z.string()).max(10).optional(),
  tenantId: z.string().uuid().optional(),
  tenantSlug: z.string().trim().regex(/^[a-z0-9-]+$/).optional()
});

const assignRolesSchema = z.object({
  roles: z.array(z.string()).min(1).max(10),
  userId: z.string().uuid()
});

const parseTokenRequest = (body: unknown) => {
  const tokenShape = z
    .object({
      grant_type: z.string(),
      client_id: z.string().optional(),
      client_secret: z.string().optional(),
      password: z.string().optional(),
      refresh_token: z.string().optional(),
      scope: z.string().optional(),
      tenant_slug: z.string().optional(),
      username: z.string().optional()
    })
    .parse(body);

  switch (tokenShape.grant_type) {
    case 'password':
      return z
        .object({
          grant_type: z.literal('password'),
          password: z.string().min(12),
          tenant_slug: z.string().trim().regex(/^[a-z0-9-]+$/),
          username: z.string().email()
        })
        .parse(tokenShape);
    case 'refresh_token':
      return z
        .object({
          grant_type: z.literal('refresh_token'),
          refresh_token: z.string().min(32)
        })
        .parse(tokenShape);
    case 'client_credentials':
      return z
        .object({
          client_id: z.string().trim().min(3).max(128),
          client_secret: z.string().min(12),
          grant_type: z.literal('client_credentials'),
          scope: z.string().optional()
        })
        .parse(tokenShape);
    default:
      throw badRequest('Unsupported grant_type supplied.', 'unsupported_grant_type');
  }
};

const getRequestMetadata = (request: FastifyRequest) => ({
  ipAddress: request.ip,
  userAgent: request.headers['user-agent'] ?? null
});

const parseBody = <T>(schema: z.ZodSchema<T>, request: FastifyRequest): T => {
  try {
    return schema.parse(request.body);
  } catch (error) {
    if (error instanceof ZodError) {
      throw badRequest(error.issues.map((issue) => issue.message).join('; '), 'validation_error');
    }

    throw error;
  }
};

export const registerRoutes = async (
  app: FastifyInstance,
  context: ApplicationContext
): Promise<void> => {
  const bootstrapTenant = new BootstrapTenantUseCase(context);
  const registerUser = new RegisterUserUseCase(context);
  const passwordGrant = new PasswordGrantUseCase(context);
  const refreshTokenGrant = new RefreshTokenUseCase(context);
  const clientCredentialsGrant = new ClientCredentialsUseCase(context);
  const getCurrentUser = new GetCurrentUserUseCase(context);
  const assignRoles = new AssignRolesUseCase(context);

  app.get('/health/live', async () => ({
    service: 'auth',
    status: 'ok'
  }));

  app.get('/health/ready', async (_request, reply) => {
    try {
      await context.database.query('SELECT 1');
      return {
        service: 'auth',
        status: 'ready'
      };
    } catch {
      reply.status(503);
      return {
        service: 'auth',
        status: 'unavailable'
      };
    }
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('content-type', context.metrics.registry.contentType);
    return context.metrics.registry.metrics();
  });

  app.post('/api/v1/tenants/bootstrap', async (request, reply) => {
    const input = parseBody(bootstrapTenantSchema, request);
    const result = await bootstrapTenant.execute({
      ...getRequestMetadata(request),
      ...input
    });

    reply.status(201);
    return result;
  });

  app.post(
    '/api/v1/auth/register',
    {
      preHandler: createOptionalAuth(context)
    },
    async (request, reply) => {
      const input = parseBody(registerUserSchema, request);

      if (!request.principal && !context.config.allowSelfRegistration) {
        throw forbidden('Self-registration is disabled.');
      }

      const result = await registerUser.execute({
        ...getRequestMetadata(request),
        ...input,
        ...(request.principal ? { actor: request.principal } : {})
      });

      reply.status(201);
      return result;
    }
  );

  app.post(
    '/api/v1/oauth/token',
    {
      config: {
        rateLimit: {
          max: 20,
          timeWindow: '1 minute'
        }
      }
    },
    async (request, reply) => {
      try {
        const tokenRequest = parseTokenRequest(request.body);
        const metadata = getRequestMetadata(request);

        switch (tokenRequest.grant_type) {
          case 'password': {
            const result = await passwordGrant.execute({
              ...metadata,
              password: tokenRequest.password,
              tenantSlug: tokenRequest.tenant_slug,
              username: tokenRequest.username
            });

            return {
              access_token: result.accessToken,
              expires_in: result.expiresIn,
              refresh_token: result.refreshToken,
              scope: result.scope,
              token_type: 'Bearer'
            };
          }
          case 'refresh_token': {
            const result = await refreshTokenGrant.execute({
              ...metadata,
              refreshToken: tokenRequest.refresh_token
            });

            return {
              access_token: result.accessToken,
              expires_in: result.expiresIn,
              refresh_token: result.refreshToken,
              scope: result.scope,
              token_type: 'Bearer'
            };
          }
          case 'client_credentials': {
            const result = await clientCredentialsGrant.execute({
              ...metadata,
              clientId: tokenRequest.client_id,
              clientSecret: tokenRequest.client_secret,
              ...(tokenRequest.scope ? { scope: tokenRequest.scope } : {})
            });

            return {
              access_token: result.accessToken,
              expires_in: result.expiresIn,
              scope: result.scope,
              token_type: 'Bearer'
            };
          }
        }
      } catch (error) {
        if (error instanceof ZodError) {
          throw badRequest(error.issues.map((issue) => issue.message).join('; '), 'validation_error');
        }

        throw error;
      }

      reply.status(500);
      return {
        code: 'unexpected_state'
      };
    }
  );

  app.get(
    '/api/v1/users/me',
    {
      preHandler: createRequireAuth(context)
    },
    async (request) => {
      return getCurrentUser.execute(request.principal!);
    }
  );

  app.post(
    '/api/v1/admin/roles/assign',
    {
      preHandler: createRequireAuth(context, ['tenant_admin'])
    },
    async (request) => {
      const input = parseBody(assignRolesSchema, request);
      return assignRoles.execute({
        ...getRequestMetadata(request),
        ...input,
        actor: request.principal!
      });
    }
  );

  app.get('/api/v1/oidc/.well-known/openid-configuration', async () =>
    context.accessTokenService.getDiscoveryDocument(context.config.publicBaseUrl)
  );

  app.get('/api/v1/oidc/.well-known/jwks.json', async () => context.accessTokenService.getJwks());

  app.get(
    '/api/v1/oidc/userinfo',
    {
      preHandler: createRequireAuth(context)
    },
    async (request) => {
      const profile = await getCurrentUser.execute(request.principal!);

      return {
        email: profile.email,
        family_name: profile.familyName,
        given_name: profile.givenName,
        roles: profile.roles,
        sub: profile.id,
        tenant_id: profile.tenantId,
        tenant_name: profile.tenantName,
        tenant_slug: profile.tenantSlug
      };
    }
  );
};
