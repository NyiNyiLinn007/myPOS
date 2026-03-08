import { badRequest, conflict, notFound } from '../domain/errors';
import type { CatalogPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface ReserveInventoryInput {
  principal: CatalogPrincipal;
  reservationKey: string;
  productId: string;
  storeId: string;
  quantity: number;
  referenceType?: string | undefined;
  referenceId?: string | undefined;
}

export class ReserveInventoryUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ReserveInventoryInput) {
    if (input.quantity <= 0) {
      throw badRequest('Reservation quantity must be greater than zero.', 'invalid_quantity');
    }

    return this.context.database.withTransaction(async (client) => {
      const existingReservation =
        await this.context.repositories.inventory.findReservationByKeyForUpdate(
          input.principal.tenantId,
          input.reservationKey,
          client
        );

      if (existingReservation) {
        if (
          existingReservation.productId === input.productId &&
          existingReservation.storeId === input.storeId &&
          existingReservation.quantity === input.quantity &&
          existingReservation.status === 'active'
        ) {
          const availability = await this.context.repositories.inventory.getAvailabilityForUpdate(
            input.principal.tenantId,
            input.productId,
            input.storeId,
            client
          );

          return {
            availability,
            reservation: existingReservation
          };
        }

        throw conflict('The reservation key is already in use.', 'reservation_exists');
      }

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

      if (availability.availableQty < input.quantity) {
        this.context.metrics.inventoryCounter.inc({
          operation: 'reserve',
          outcome: 'conflict'
        });
        throw conflict('Insufficient inventory available to reserve.', 'insufficient_inventory');
      }

      const resultingReserved = availability.reservedQty + input.quantity;

      await this.context.repositories.inventory.savePosition(
        {
          onHandQty: availability.onHandQty,
          productId: input.productId,
          reservedQty: resultingReserved,
          storeId: input.storeId
        },
        client
      );

      const reservation = await this.context.repositories.inventory.createReservation(
        {
          productId: input.productId,
          quantity: input.quantity,
          referenceId: input.referenceId ?? null,
          referenceType: input.referenceType ?? null,
          reservationKey: input.reservationKey,
          storeId: input.storeId,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.inventory.appendMovement(
        {
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          metadata: {
            reservationKey: input.reservationKey
          },
          movementType: 'reservation',
          onHandDelta: 0,
          productId: input.productId,
          reason: 'inventory_reserved',
          referenceId: input.referenceId ?? null,
          referenceType: input.referenceType ?? null,
          reservedDelta: input.quantity,
          resultingOnHand: availability.onHandQty,
          resultingReserved,
          storeId: input.storeId,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: input.reservationKey,
          payload: {
            productId: input.productId,
            quantity: input.quantity,
            reservationKey: input.reservationKey,
            storeId: input.storeId,
            tenantId: input.principal.tenantId
          },
          topic: 'inventory.stock.reserved'
        },
        client
      );

      this.context.metrics.inventoryCounter.inc({
        operation: 'reserve',
        outcome: 'success'
      });

      return {
        availability: {
          availableQty: availability.onHandQty - resultingReserved,
          onHandQty: availability.onHandQty,
          productId: input.productId,
          reservedQty: resultingReserved,
          storeId: input.storeId
        },
        reservation
      };
    });
  }
}
