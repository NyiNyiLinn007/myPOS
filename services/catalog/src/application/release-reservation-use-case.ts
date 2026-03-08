import { conflict, notFound } from '../domain/errors';
import type { CatalogPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface ReleaseReservationInput {
  principal: CatalogPrincipal;
  reservationKey: string;
}

export class ReleaseReservationUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ReleaseReservationInput) {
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

      if (reservation.status === 'released') {
        return {
          availability,
          reservation
        };
      }

      if (reservation.status === 'committed') {
        throw conflict('A committed reservation cannot be released.', 'reservation_committed');
      }

      const resultingReserved = Math.max(availability.reservedQty - reservation.quantity, 0);

      await this.context.repositories.inventory.savePosition(
        {
          onHandQty: availability.onHandQty,
          productId: reservation.productId,
          reservedQty: resultingReserved,
          storeId: reservation.storeId
        },
        client
      );

      await this.context.repositories.inventory.updateReservationStatus(
        reservation.id,
        'released',
        client
      );

      await this.context.repositories.inventory.appendMovement(
        {
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          metadata: {
            reservationKey: reservation.reservationKey
          },
          movementType: 'release',
          onHandDelta: 0,
          productId: reservation.productId,
          reason: 'inventory_reservation_released',
          referenceId: reservation.referenceId,
          referenceType: reservation.referenceType,
          reservedDelta: -reservation.quantity,
          resultingOnHand: availability.onHandQty,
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
            reservationKey: reservation.reservationKey,
            resultingReserved,
            tenantId: input.principal.tenantId
          },
          topic: 'inventory.stock.released'
        },
        client
      );

      this.context.metrics.inventoryCounter.inc({
        operation: 'release',
        outcome: 'success'
      });

      return {
        availability: {
          availableQty: availability.onHandQty - resultingReserved,
          onHandQty: availability.onHandQty,
          productId: reservation.productId,
          reservedQty: resultingReserved,
          storeId: reservation.storeId
        },
        reservation: {
          ...reservation,
          status: 'released' as const
        }
      };
    });
  }
}
