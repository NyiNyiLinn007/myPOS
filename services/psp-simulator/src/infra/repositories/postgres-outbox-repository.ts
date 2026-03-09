import type { PoolClient } from 'pg';

import type { OutboxEventInput } from '../../domain/models';
import type { PgDatabase } from '../database';

import type { OutboxRepository } from './contracts';

export class PostgresOutboxRepository implements OutboxRepository {
  public constructor(private readonly database: PgDatabase) {}

  public async enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void> {
    const executor = client ?? this.database.pool;

    await executor.query(
      `
        INSERT INTO outbox_events (
          topic,
          event_key,
          payload,
          headers
        )
        VALUES ($1, $2, $3::JSONB, $4::JSONB)
      `,
      [input.topic, input.eventKey, JSON.stringify(input.payload), JSON.stringify(input.headers ?? {})]
    );
  }
}
