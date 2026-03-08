import type { PoolClient } from 'pg';

import type { InventoryAvailability, InventoryReservationRecord } from '../../domain/models';
import type { PgDatabase } from '../database';
import type {
  CreateReservationInput,
  InventoryPositionRecord,
  InventoryRepository,
  StockMovementInput
} from './contracts';

interface AvailabilityRow {
  on_hand_qty: string | null;
  reserved_qty: string | null;
}

interface ReservationRow {
  id: string;
  tenant_id: string;
  reservation_key: string;
  product_id: string;
  store_id: string;
  quantity: string;
  status: 'active' | 'released' | 'committed';
  reference_type: string | null;
  reference_id: string | null;
  created_at: Date;
  updated_at: Date;
}

const mapAvailability = (
  productId: string,
  storeId: string,
  row?: AvailabilityRow
): InventoryAvailability => {
  const onHandQty = row ? Number(row.on_hand_qty ?? '0') : 0;
  const reservedQty = row ? Number(row.reserved_qty ?? '0') : 0;

  return {
    availableQty: onHandQty - reservedQty,
    onHandQty,
    productId,
    reservedQty,
    storeId
  };
};

const mapReservation = (row: ReservationRow): InventoryReservationRecord => ({
  createdAt: row.created_at,
  id: row.id,
  productId: row.product_id,
  quantity: Number(row.quantity),
  referenceId: row.reference_id,
  referenceType: row.reference_type,
  reservationKey: row.reservation_key,
  status: row.status,
  storeId: row.store_id,
  tenantId: row.tenant_id,
  updatedAt: row.updated_at
});

export class PostgresInventoryRepository implements InventoryRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async getAvailability(
    tenantId: string,
    productId: string,
    storeId: string,
    client?: PoolClient
  ): Promise<InventoryAvailability> {
    const executor = client ?? this.database.pool;
    const result = await executor.query<AvailabilityRow>(
      `
        SELECT inventory_positions.on_hand_qty::TEXT AS on_hand_qty,
               inventory_positions.reserved_qty::TEXT AS reserved_qty
        FROM inventory_positions
        JOIN products ON products.id = inventory_positions.product_id
        WHERE products.tenant_id = $1
          AND inventory_positions.product_id = $2
          AND inventory_positions.store_id = $3
      `,
      [tenantId, productId, storeId]
    );

    return mapAvailability(productId, storeId, result.rows[0]);
  }

  public async getAvailabilityForUpdate(
    tenantId: string,
    productId: string,
    storeId: string,
    client: PoolClient
  ): Promise<InventoryAvailability> {
    const result = await client.query<AvailabilityRow>(
      `
        SELECT inventory_positions.on_hand_qty::TEXT AS on_hand_qty,
               inventory_positions.reserved_qty::TEXT AS reserved_qty
        FROM inventory_positions
        JOIN products ON products.id = inventory_positions.product_id
        WHERE products.tenant_id = $1
          AND inventory_positions.product_id = $2
          AND inventory_positions.store_id = $3
        FOR UPDATE
      `,
      [tenantId, productId, storeId]
    );

    return mapAvailability(productId, storeId, result.rows[0]);
  }

  public async savePosition(position: InventoryPositionRecord, client: PoolClient): Promise<void> {
    await client.query(
      `
        INSERT INTO inventory_positions (product_id, store_id, on_hand_qty, reserved_qty)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (product_id, store_id)
        DO UPDATE
        SET on_hand_qty = EXCLUDED.on_hand_qty,
            reserved_qty = EXCLUDED.reserved_qty
      `,
      [position.productId, position.storeId, position.onHandQty, position.reservedQty]
    );
  }

  public async appendMovement(input: StockMovementInput, client?: PoolClient): Promise<void> {
    const executor = client ?? this.database.pool;
    await executor.query(
      `
        INSERT INTO stock_movements (
          tenant_id,
          product_id,
          store_id,
          movement_type,
          on_hand_delta,
          reserved_delta,
          resulting_on_hand,
          resulting_reserved,
          reason,
          reference_type,
          reference_id,
          actor_type,
          actor_id,
          metadata
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14::JSONB)
      `,
      [
        input.tenantId,
        input.productId,
        input.storeId,
        input.movementType,
        input.onHandDelta,
        input.reservedDelta,
        input.resultingOnHand,
        input.resultingReserved,
        input.reason,
        input.referenceType,
        input.referenceId,
        input.actorType,
        input.actorId,
        JSON.stringify(input.metadata)
      ]
    );
  }

  public async createReservation(
    input: CreateReservationInput,
    client: PoolClient
  ): Promise<InventoryReservationRecord> {
    const result = await client.query<ReservationRow>(
      `
        INSERT INTO inventory_reservations (
          tenant_id,
          reservation_key,
          product_id,
          store_id,
          quantity,
          status,
          reference_type,
          reference_id
        )
        VALUES ($1, $2, $3, $4, $5, 'active', $6, $7)
        RETURNING
          id,
          tenant_id,
          reservation_key,
          product_id,
          store_id,
          quantity::TEXT AS quantity,
          status,
          reference_type,
          reference_id,
          created_at,
          updated_at
      `,
      [
        input.tenantId,
        input.reservationKey,
        input.productId,
        input.storeId,
        input.quantity,
        input.referenceType,
        input.referenceId
      ]
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error('Reservation insert did not return a row.');
    }
    return mapReservation(row);
  }

  public async findReservationByKeyForUpdate(
    tenantId: string,
    reservationKey: string,
    client: PoolClient
  ): Promise<InventoryReservationRecord | null> {
    const result = await client.query<ReservationRow>(
      `
        SELECT
          id,
          tenant_id,
          reservation_key,
          product_id,
          store_id,
          quantity::TEXT AS quantity,
          status,
          reference_type,
          reference_id,
          created_at,
          updated_at
        FROM inventory_reservations
        WHERE tenant_id = $1 AND reservation_key = $2
        FOR UPDATE
      `,
      [tenantId, reservationKey]
    );

    return result.rows[0] ? mapReservation(result.rows[0]) : null;
  }

  public async updateReservationStatus(
    reservationId: string,
    status: 'released' | 'committed',
    client: PoolClient
  ): Promise<void> {
    await client.query(
      `
        UPDATE inventory_reservations
        SET status = $2
        WHERE id = $1
      `,
      [reservationId, status]
    );
  }
}
