import { conflict, notFound } from '../domain/errors';
import type { CatalogPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface CommitReservationInput {
  principal: CatalogPrincipal;
  reservationKey: string;
}

export class CommitReservationUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CommitReservationInput) {
    return this.context.database.withTransaction(async (client) => {
      const reservation = await this.context.repositories.inventory.findReservationByKeyForUpdate(
        input.principal.tenantId,
        input.reservationKey,
        client
      );

      if (!reservation) {
        throw notFound('Reservation not found.');
      }

      const availability = await this.context.repositories.inventory.getAvailabilityForUpdate(
        input.principal.tenantId,
        reservation.productId,
        reservation.storeId,
        client
      );

      if (reservation.status === 'committed') {
        return {
          availability,
          reservation
        };
      }

      if (reservation.status === 'released') {
        throw conflict('A released reservation cannot be committed.', 'reservation_released');
      }

      const resultingOnHand = availability.onHandQty - reservation.quantity;
      const resultingReserved = availability.reservedQty - reservation.quantity;

      if (!this.context.config.allowNegativeStock && resultingOnHand < 0) {
        throw conflict('Inventory cannot go below zero.', 'negative_stock');
      }

      if (resultingReserved < 0) {
        throw conflict('Reserved quantity cannot go below zero.', 'negative_reserved');
      }

      await this.context.repositories.inventory.savePosition(
        {
          onHandQty: resultingOnHand,
          productId: reservation.productId,
          reservedQty: resultingReserved,
          storeId: reservation.storeId
        },
        client
      );

      await this.context.repositories.inventory.updateReservationStatus(
        reservation.id,
        'committed',
        client
      );

      await this.context.repositories.inventory.appendMovement(
        {
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          metadata: {
            reservationKey: reservation.reservationKey
          },
          movementType: 'commit',
          onHandDelta: -reservation.quantity,
          productId: reservation.productId,
          reason: 'inventory_reservation_committed',
          referenceId: reservation.referenceId,
          referenceType: reservation.referenceType,
          reservedDelta: -reservation.quantity,
          resultingOnHand,
          resultingReserved,
          storeId: reservation.storeId,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: reservation.reservationKey,
          payload: {
            productId: reservation.productId,
            reservationKey: reservation.reservationKey,
            resultingOnHand,
            resultingReserved,
            tenantId: input.principal.tenantId
          },
          topic: 'inventory.stock.committed'
        },
        client
      );

      this.context.metrics.inventoryCounter.inc({
        operation: 'commit',
        outcome: 'success'
      });

      return {
        availability: {
          availableQty: resultingOnHand - resultingReserved,
          onHandQty: resultingOnHand,
          productId: reservation.productId,
          reservedQty: resultingReserved,
          storeId: reservation.storeId
        },
        reservation: {
          ...reservation,
          status: 'committed' as const
        }
      };
    });
  }
}
