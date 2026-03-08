import { badRequest, conflict, notFound } from '../domain/errors';
import {
  normalizeBarcode,
  normalizeCurrencyCode,
  normalizeSku,
  type CatalogPrincipal,
  type ProductDetail
} from '../domain/models';
import { isUniqueViolation } from '../infra/postgres-errors';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface CreateProductInput {
  principal: CatalogPrincipal;
  sku: string;
  barcode?: string | undefined;
  name: string;
  description?: string | undefined;
  unitOfMeasure: string;
  taxRateId: string;
  prices: Array<{
    storeId?: string | undefined;
    currencyCode: string;
    amountMinor: number;
  }>;
  initialStock?: {
    storeId: string;
    quantity: number;
  } | undefined;
}

export class CreateProductUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CreateProductInput): Promise<ProductDetail> {
    if (input.prices.length === 0) {
      throw badRequest('At least one price record is required.', 'missing_prices');
    }

    const distinctPriceKeys = new Set<string>();
    for (const price of input.prices) {
      const key = `${price.storeId ?? 'global'}:${normalizeCurrencyCode(price.currencyCode)}`;
      if (distinctPriceKeys.has(key)) {
        throw badRequest('Duplicate price entries are not allowed.', 'duplicate_price');
      }
      distinctPriceKeys.add(key);
    }

    try {
      return await this.context.database.withTransaction(async (client) => {
        const taxRate = await this.context.repositories.catalog.findTaxRateById(
          input.principal.tenantId,
          input.taxRateId,
          client
        );

        if (!taxRate) {
          throw notFound('Tax rate not found.');
        }

        if (input.initialStock) {
          const store = await this.context.repositories.catalog.findStoreById(
            input.principal.tenantId,
            input.initialStock.storeId,
            client
          );
          if (!store) {
            throw notFound('Initial stock store was not found.');
          }
        }

        const product = await this.context.repositories.catalog.createProduct(
          {
            barcode: normalizeBarcode(input.barcode),
            description: input.description?.trim() ?? null,
            name: input.name.trim(),
            sku: normalizeSku(input.sku),
            taxRateId: input.taxRateId,
            tenantId: input.principal.tenantId,
            unitOfMeasure: input.unitOfMeasure.trim()
          },
          client
        );

        await this.context.repositories.catalog.createPrices(
          product.id,
          input.prices.map((price) => ({
            amountMinor: price.amountMinor,
            currencyCode: normalizeCurrencyCode(price.currencyCode),
            storeId: price.storeId ?? null
          })),
          client
        );

        if (input.initialStock && input.initialStock.quantity !== 0) {
          await this.context.repositories.inventory.savePosition(
            {
              onHandQty: input.initialStock.quantity,
              productId: product.id,
              reservedQty: 0,
              storeId: input.initialStock.storeId
            },
            client
          );

          await this.context.repositories.inventory.appendMovement(
            {
              actorId: input.principal.sub,
              actorType: actorTypeFromPrincipal(input.principal),
              metadata: {
                source: 'create-product'
              },
              movementType: 'initial_load',
              onHandDelta: input.initialStock.quantity,
              productId: product.id,
              reason: 'initial_stock_load',
              referenceId: null,
              referenceType: null,
              reservedDelta: 0,
              resultingOnHand: input.initialStock.quantity,
              resultingReserved: 0,
              storeId: input.initialStock.storeId,
              tenantId: input.principal.tenantId
            },
            client
          );
        }

        await this.context.repositories.outbox.enqueue(
          {
            eventKey: product.id,
            payload: {
              barcode: product.barcode,
              productId: product.id,
              sku: product.sku,
              tenantId: product.tenantId
            },
            topic: 'catalog.product.created'
          },
          client
        );

        this.context.metrics.productCounter.inc({ outcome: 'success' });

        const detail = await this.context.repositories.catalog.getProductDetail(
          input.principal.tenantId,
          product.id,
          input.initialStock?.storeId ?? input.prices[0]?.storeId ?? null,
          input.prices[0] ? normalizeCurrencyCode(input.prices[0].currencyCode) : null,
          client
        );

        if (!detail) {
          throw notFound('Created product could not be reloaded.');
        }

        return detail;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        this.context.metrics.productCounter.inc({ outcome: 'duplicate' });
        throw conflict('The SKU or barcode already exists for the tenant.', 'product_exists');
      }
      this.context.metrics.productCounter.inc({ outcome: 'error' });
      throw error;
    }
  }
}
