import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';

import { forbidden, unauthorized } from '../domain/errors';
import type { ApplicationContext } from '../application/context';

const extractClientToken = (request: FastifyRequest): string | null => {
  const clientTokenHeader = request.headers['x-edge-client-token'];

  if (typeof clientTokenHeader === 'string' && clientTokenHeader.trim()) {
    return clientTokenHeader.trim();
  }

  const authorization = request.headers.authorization;

  if (typeof authorization === 'string' && authorization.startsWith('Bearer ')) {
    return authorization.slice('Bearer '.length).trim();
  }

  return null;
};

export const createRequireClientToken = (
  context: ApplicationContext,
  requiredScope: string
): preHandlerHookHandler => {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const clientToken = extractClientToken(request);

    if (!clientToken) {
      throw unauthorized('An edge client token is required.');
    }

    const client = await context.repositories.edgeConnector.getClientByTokenHash(
      context.tokenService.hashToken(clientToken)
    );

    if (!client) {
      throw unauthorized('The supplied edge client token is invalid.');
    }

    if (!client.scopes.includes(requiredScope)) {
      throw forbidden('The paired client is missing a required edge scope.');
    }

    request.edgeClient = client;
  };
};
