import type { OrdersPrincipal } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: OrdersPrincipal;
  }
}
