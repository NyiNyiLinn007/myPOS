import type { CatalogPrincipal } from '../domain/models';
import { normalizeCurrencyCode } from '../domain/models';

import type { ApplicationContext } from './context';

export interface SearchProductsInput {
  principal: CatalogPrincipal;
  q?: string | undefined;
  barcode?: string | undefined;
  storeId?: string | undefined;
  currencyCode?: string | undefined;
}

export class SearchProductsUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: SearchProductsInput) {
    return this.context.repositories.catalog.searchProducts({
      barcode: input.barcode?.trim() ?? null,
      currencyCode: input.currencyCode ? normalizeCurrencyCode(input.currencyCode) : null,
      q: input.q?.trim() ?? null,
      storeId: input.storeId ?? null,
      tenantId: input.principal.tenantId
    });
  }
}
