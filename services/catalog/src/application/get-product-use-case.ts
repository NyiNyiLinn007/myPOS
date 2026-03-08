import { notFound } from '../domain/errors';
import type { CatalogPrincipal } from '../domain/models';
import { normalizeCurrencyCode } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetProductInput {
  principal: CatalogPrincipal;
  productId: string;
  storeId?: string | undefined;
  currencyCode?: string | undefined;
}

export class GetProductUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetProductInput) {
    const product = await this.context.repositories.catalog.getProductDetail(
      input.principal.tenantId,
      input.productId,
      input.storeId ?? null,
      input.currencyCode ? normalizeCurrencyCode(input.currencyCode) : null
    );

    if (!product) {
      throw notFound('Product not found.');
    }

    return product;
  }
}
