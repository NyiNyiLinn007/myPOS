import type { NotificationsPrincipal } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: NotificationsPrincipal;
  }
}
