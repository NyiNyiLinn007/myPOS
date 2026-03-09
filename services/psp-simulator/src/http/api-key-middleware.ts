import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';

import { unauthorized } from '../domain/errors';
import type { ApplicationContext } from '../application/context';

export const createRequireApiKey = (context: ApplicationContext): preHandlerHookHandler => {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const apiKey = request.headers['x-api-key'];

    if (typeof context.config.simulatorApiKey === 'string' && context.config.simulatorApiKey.length > 0) {
      if (apiKey !== context.config.simulatorApiKey) {
        throw unauthorized('A valid x-api-key header is required.');
      }
      return;
    }

    if (!context.config.allowInsecureDevAuth) {
      throw unauthorized('API key authentication is required in this environment.');
    }
  };
};
