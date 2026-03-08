import type { PaymentsPrincipal } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: PaymentsPrincipal;
  }
}
