import { conflict } from '../domain/errors';
import { normalizeCode } from '../domain/models';
import { isUniqueViolation } from '../infra/postgres-errors';

import type { CatalogPrincipal, StoreRecord } from '../domain/models';
import type { ApplicationContext } from './context';

export interface CreateStoreInput {
  principal: CatalogPrincipal;
  code: string;
  name: string;
}

export class CreateStoreUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CreateStoreInput): Promise<StoreRecord> {
    try {
      return await this.context.database.withTransaction(async (client) => {
        const store = await this.context.repositories.catalog.createStore(
          {
            code: normalizeCode(input.code),
            name: input.name.trim(),
            tenantId: input.principal.tenantId
          },
          client
        );

        await this.context.repositories.outbox.enqueue(
          {
            eventKey: store.id,
            payload: {
              code: store.code,
              storeId: store.id,
              tenantId: store.tenantId
            },
            topic: 'catalog.store.created'
          },
          client
        );

        return store;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('A store with this code already exists for the tenant.', 'store_exists');
      }
      throw error;
    }
  }
}
