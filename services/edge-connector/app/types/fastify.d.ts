import 'fastify';

import type { EdgeClientRecord } from '../domain/models';

declare module 'fastify' {
  interface FastifyRequest {
    edgeClient?: EdgeClientRecord | undefined;
  }
}
