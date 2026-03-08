import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';

import { forbidden, unauthorized } from '../domain/errors';
import type { RoleName } from '../domain/models';
import type { ApplicationContext } from '../application/context';

const extractBearerToken = (request: FastifyRequest): string => {
  const header = request.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    throw unauthorized('A bearer token is required.');
  }

  return header.slice('Bearer '.length).trim();
};

export const createRequireAuth = (
  context: ApplicationContext,
  requiredRoles: RoleName[] = []
): preHandlerHookHandler => {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const token = extractBearerToken(request);
    const principal = context.accessTokenService.verify(token);

    if (
      requiredRoles.length > 0 &&
      !requiredRoles.some((role) => principal.roles.includes(role))
    ) {
      throw forbidden('The caller does not hold a required role.');
    }

    request.principal = principal;
  };
};

export const createOptionalAuth = (
  context: ApplicationContext
): preHandlerHookHandler => {
  return async (request: FastifyRequest) => {
    const header = request.headers.authorization;

    if (!header) {
      return;
    }

    const token = extractBearerToken(request);
    request.principal = context.accessTokenService.verify(token);
  };
};
