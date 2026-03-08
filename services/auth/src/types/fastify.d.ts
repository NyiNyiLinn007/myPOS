import type { AuthPrincipal } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: AuthPrincipal;
  }
}
