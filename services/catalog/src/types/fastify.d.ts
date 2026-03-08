import type { CatalogPrincipal } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: CatalogPrincipal;
  }
}
