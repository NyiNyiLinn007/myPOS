import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';

import { forbidden } from '../domain/errors';
import type { ApplicationContext } from '../application/context';

export interface AuthorizationRequirements {
  scopes: string[];
  roles: string[];
}

export const attachPrincipal = (context: ApplicationContext): preHandlerHookHandler => {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    try {
      request.principal = request.headers.authorization
        ? context.tokenVerifier.verifyAuthorizationHeader(request.headers.authorization)
        : context.tokenVerifier.fromDevHeaders(request.headers as Record<string, unknown>);
    } catch {
      request.principal = undefined;
    }
  };
};

export const createRequireGatewayAuth = (
  context: ApplicationContext,
  requirements: AuthorizationRequirements
): preHandlerHookHandler => {
  return async (request: FastifyRequest, _reply: FastifyReply) => {
    const principal = request.headers.authorization
      ? context.tokenVerifier.verifyAuthorizationHeader(request.headers.authorization)
      : context.tokenVerifier.fromDevHeaders(request.headers as Record<string, unknown>);

    if (
      requirements.scopes.length > 0 &&
      !requirements.scopes.some((scope) => principal.scopes.includes(scope))
    ) {
      throw forbidden('The caller is missing a required scope.');
    }

    if (
      requirements.roles.length > 0 &&
      !requirements.roles.some((role) => principal.roles.includes(role))
    ) {
      throw forbidden('The caller is missing a required role.');
    }

    request.principal = principal;
  };
};
