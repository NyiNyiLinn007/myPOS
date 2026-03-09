import { badRequest } from '../domain/errors';
import type { EdgeClientRecord } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetCommandAuditInput {
  client: EdgeClientRecord;
  limit: number;
}

export class GetCommandAuditUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetCommandAuditInput) {
    if (input.limit < 1 || input.limit > 100) {
      throw badRequest('limit must be between 1 and 100.', 'invalid_limit');
    }

    await this.context.repositories.edgeConnector.touchClientLastUsed(input.client.id, new Date());
    return this.context.repositories.edgeConnector.listCommandAudit(input.limit, input.client.id);
  }
}
