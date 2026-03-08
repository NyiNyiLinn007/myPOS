import { forbidden, notFound } from '../domain/errors';
import type { AuthPrincipal } from '../domain/models';

import type { ApplicationContext } from './context';

export class GetCurrentUserUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(principal: AuthPrincipal) {
    if (principal.tokenType !== 'user') {
      throw forbidden('User profile endpoints do not support service tokens.');
    }

    const profile = await this.context.repositories.users.getProfile(principal.sub);

    if (!profile) {
      throw notFound('Authenticated user profile was not found.');
    }

    return profile;
  }
}
