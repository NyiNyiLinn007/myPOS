import { conflict, notFound } from '../domain/errors';
import type { CatalogPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface AdjustInventoryInput {
  principal: CatalogPrincipal;
  productId: string;
  storeId: string;
  quantityDelta: number;
  reason: string;
  referenceType?: string | undefined;
  referenceId?: string | undefined;
}

export class AdjustInventoryUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: AdjustInventoryInput) {
    return this.context.database.withTransaction(async (client) => {
      const product = await this.context.repositories.catalog.findProductById(
        input.principal.tenantId,
        input.productId,
        client
      );
      if (!product) {
        throw notFound('Product not found.');
      }

      const store = await this.context.repositories.catalog.findStoreById(
        input.principal.tenantId,
        input.storeId,
        client
      );
      if (!store) {
        throw notFound('Store not found.');
      }

      const availability = await this.context.repositories.inventory.getAvailabilityForUpdate(
        input.principal.tenantId,
        input.productId,
        input.storeId,
        client
      );

      const resultingOnHand = availability.onHandQty + input.quantityDelta;

      if (!this.context.config.allowNegativeStock && resultingOnHand < 0) {
        this.context.metrics.inventoryCounter.inc({
          operation: 'adjustment',
          outcome: 'conflict'
        });
        throw conflict('Inventory cannot go below zero.', 'negative_stock');
      }

      if (resultingOnHand < availability.reservedQty) {
        this.context.metrics.inventoryCounter.inc({
          operation: 'adjustment',
          outcome: 'conflict'
        });
        throw conflict('Inventory cannot be reduced below the reserved quantity.', 'reserved_floor');
      }

      await this.context.repositories.inventory.savePosition(
        {
          onHandQty: resultingOnHand,
          productId: input.productId,
          reservedQty: availability.reservedQty,
          storeId: input.storeId
        },
        client
      );

      await this.context.repositories.inventory.appendMovement(
        {
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          metadata: {},
          movementType: 'adjustment',
          onHandDelta: input.quantityDelta,
          productId: input.productId,
          reason: input.reason,
          referenceId: input.referenceId ?? null,
          referenceType: input.referenceType ?? null,
          reservedDelta: 0,
          resultingOnHand,
          resultingReserved: availability.reservedQty,
          storeId: input.storeId,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: input.productId,
          payload: {
            delta: input.quantityDelta,
            productId: input.productId,
            resultingOnHand,
            storeId: input.storeId,
            tenantId: input.principal.tenantId
          },
          topic: 'inventory.stock.adjusted'
        },
        client
      );

      this.context.metrics.inventoryCounter.inc({
        operation: 'adjustment',
        outcome: 'success'
      });

      return {
        availableQty: resultingOnHand - availability.reservedQty,
        onHandQty: resultingOnHand,
        productId: input.productId,
        reservedQty: availability.reservedQty,
        storeId: input.storeId
      };
    });
  }
}
