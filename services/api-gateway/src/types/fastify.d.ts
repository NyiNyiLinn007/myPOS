import 'fastify';

import type { GatewayPrincipal } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    principal?: GatewayPrincipal | undefined;
  }
}
