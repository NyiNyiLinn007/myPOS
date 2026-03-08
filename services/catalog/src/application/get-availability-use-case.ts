import type { CatalogPrincipal } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetAvailabilityInput {
  principal: CatalogPrincipal;
  productId: string;
  storeId: string;
}

export class GetAvailabilityUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetAvailabilityInput) {
    return this.context.repositories.inventory.getAvailability(
      input.principal.tenantId,
      input.productId,
      input.storeId
    );
  }
}
