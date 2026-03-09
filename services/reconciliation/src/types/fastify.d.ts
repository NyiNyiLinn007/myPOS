import type { ReconciliationPrincipal } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: ReconciliationPrincipal;
  }
}
