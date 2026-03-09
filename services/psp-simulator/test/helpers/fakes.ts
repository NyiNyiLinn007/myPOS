import { randomUUID } from 'crypto';

import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../src/application/context';
import type {
  AuditLogInput,
  SimulatorOperationRecord,
  SimulatorPaymentDetail,
  SimulatorPaymentRecord,
  WebhookDeliveryRecord
} from '../../src/domain/models';
import { PgDatabase } from '../../src/infra/database';
import { SimulatorMetrics } from '../../src/infra/metrics';
import type {
  AuditLogRepository,
  CreateOperationInput,
  CreateSimulatorPaymentInput,
  CreateWebhookDeliveryInput,
  OutboxRepository,
  SimulatorRepository,
  UpdateSimulatorPaymentSnapshotInput
} from '../../src/infra/repositories/contracts';

import { createTestConfig } from './base-config';

export class FakeDatabase {
  public async query(): Promise<never> {
    throw new Error('query() is not implemented in unit tests');
  }

  public async withTransaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    return work({} as PoolClient);
  }

  public async close(): Promise<void> {
    return Promise.resolve();
  }
}

interface StoredPayment extends SimulatorPaymentRecord {
  authorizationIdempotencyKey: string;
}

export class InMemorySimulatorRepository implements SimulatorRepository {
  public readonly payments = new Map<string, StoredPayment>();
  public readonly operations = new Map<string, SimulatorOperationRecord[]>();
  public readonly deliveries = new Map<string, WebhookDeliveryRecord>();

  public async createPayment(input: CreateSimulatorPaymentInput): Promise<SimulatorPaymentRecord> {
    const payment: StoredPayment = {
      authorizationIdempotencyKey: input.authorizationIdempotencyKey,
      authorizedMinor: input.authorizedMinor,
      captureMode: input.captureMode,
      capturedMinor: input.capturedMinor,
      createdAt: new Date(),
      currencyCode: input.currencyCode,
      id: randomUUID(),
      merchantOrderId: input.merchantOrderId,
      metadata: input.metadata,
      paymentToken: input.paymentToken,
      providerPaymentId: input.providerPaymentId,
      refundedMinor: input.refundedMinor,
      scenario: input.scenario as never,
      status: input.status,
      updatedAt: new Date()
    };

    this.payments.set(payment.providerPaymentId, structuredClone(payment));
    this.operations.set(payment.id, []);
    return clonePayment(payment);
  }

  public async findPaymentByAuthorizationIdempotency(
    idempotencyKey: string
  ): Promise<SimulatorPaymentRecord | null> {
    const payment = [...this.payments.values()].find(
      (candidate) => candidate.authorizationIdempotencyKey === idempotencyKey
    );

    return payment ? clonePayment(payment) : null;
  }

  public async findPaymentByProviderPaymentIdForUpdate(
    providerPaymentId: string
  ): Promise<SimulatorPaymentRecord | null> {
    const payment = this.payments.get(providerPaymentId);
    return payment ? clonePayment(payment) : null;
  }

  public async updatePaymentSnapshot(
    input: UpdateSimulatorPaymentSnapshotInput
  ): Promise<SimulatorPaymentRecord> {
    const payment = [...this.payments.values()].find((candidate) => candidate.id === input.paymentId);

    if (!payment) {
      throw new Error('Payment not found.');
    }

    if (input.status !== undefined) {
      payment.status = input.status;
    }
    if (input.authorizedMinor !== undefined) {
      payment.authorizedMinor = input.authorizedMinor;
    }
    if (input.capturedMinor !== undefined) {
      payment.capturedMinor = input.capturedMinor;
    }
    if (input.refundedMinor !== undefined) {
      payment.refundedMinor = input.refundedMinor;
    }
    payment.updatedAt = new Date();

    this.payments.set(payment.providerPaymentId, structuredClone(payment));
    return clonePayment(payment);
  }

  public async appendOperation(input: CreateOperationInput): Promise<SimulatorOperationRecord> {
    const operation: SimulatorOperationRecord = {
      amountMinor: input.amountMinor,
      createdAt: new Date(),
      failureCode: input.failureCode,
      failureMessage: input.failureMessage,
      id: randomUUID(),
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata,
      operationType: input.operationType,
      paymentId: input.paymentId,
      providerOperationId: input.providerOperationId,
      status: input.status
    };

    const operations = this.operations.get(input.paymentId) ?? [];
    operations.push(structuredClone(operation));
    this.operations.set(input.paymentId, operations);
    return structuredClone(operation);
  }

  public async findOperationByIdempotency(
    paymentId: string,
    operationType: SimulatorOperationRecord['operationType'],
    idempotencyKey: string
  ): Promise<SimulatorOperationRecord | null> {
    return (
      this.operations
        .get(paymentId)
        ?.find(
          (candidate) =>
            candidate.operationType === operationType &&
            candidate.idempotencyKey === idempotencyKey
        ) ?? null
    );
  }

  public async getPaymentDetail(
    providerPaymentId: string
  ): Promise<SimulatorPaymentDetail | null> {
    const payment = this.payments.get(providerPaymentId);

    if (!payment) {
      return null;
    }

    return {
      ...clonePayment(payment),
      operations: structuredClone(this.operations.get(payment.id) ?? [])
    };
  }

  public async createWebhookDelivery(
    input: CreateWebhookDeliveryInput
  ): Promise<WebhookDeliveryRecord> {
    const delivery: WebhookDeliveryRecord = {
      callbackUrl: input.callbackUrl,
      createdAt: new Date(),
      deliveryId: input.deliveryId,
      deliveryStatus: input.deliveryStatus,
      headers: input.headers,
      id: randomUUID(),
      payload: input.payload,
      providerPaymentId: input.providerPaymentId,
      responseStatusCode: input.responseStatusCode,
      webhookType: input.webhookType
    };

    this.deliveries.set(input.deliveryId, structuredClone(delivery));
    return structuredClone(delivery);
  }
}

export class InMemoryAuditLogRepository implements AuditLogRepository {
  public readonly items: AuditLogInput[] = [];

  public async append(input: AuditLogInput): Promise<void> {
    this.items.push(structuredClone(input));
  }
}

export class InMemoryOutboxRepository implements OutboxRepository {
  public readonly items: Array<{ topic: string; eventKey: string; payload: Record<string, unknown> }> = [];

  public async enqueue(input: { topic: string; eventKey: string; payload: Record<string, unknown> }): Promise<void> {
    this.items.push(structuredClone(input));
  }
}

export interface SimulatorUnitTestContext {
  context: ApplicationContext;
  simulator: InMemorySimulatorRepository;
  auditLogs: InMemoryAuditLogRepository;
  outbox: InMemoryOutboxRepository;
}

export const createUnitTestContext = (): SimulatorUnitTestContext => {
  const config = createTestConfig();
  const simulator = new InMemorySimulatorRepository();
  const auditLogs = new InMemoryAuditLogRepository();
  const outbox = new InMemoryOutboxRepository();

  return {
    auditLogs,
    context: {
      config,
      database: new FakeDatabase() as unknown as PgDatabase,
      metrics: new SimulatorMetrics(),
      repositories: {
        auditLogs,
        outbox,
        simulator
      }
    },
    outbox,
    simulator
  };
};

const clonePayment = (payment: StoredPayment): SimulatorPaymentRecord => ({
  authorizedMinor: payment.authorizedMinor,
  captureMode: payment.captureMode,
  capturedMinor: payment.capturedMinor,
  createdAt: payment.createdAt,
  currencyCode: payment.currencyCode,
  id: payment.id,
  merchantOrderId: payment.merchantOrderId,
  metadata: structuredClone(payment.metadata),
  paymentToken: payment.paymentToken,
  providerPaymentId: payment.providerPaymentId,
  refundedMinor: payment.refundedMinor,
  scenario: structuredClone(payment.scenario),
  status: payment.status,
  updatedAt: payment.updatedAt
});
