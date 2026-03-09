import type { PoolClient } from 'pg';

import type {
  AuditLogInput,
  OutboxEventInput,
  SimulatorOperationRecord,
  SimulatorPaymentDetail,
  SimulatorPaymentRecord,
  SimulatorPaymentStatus,
  WebhookDeliveryRecord,
  WebhookType
} from '../../domain/models';

export interface CreateSimulatorPaymentInput {
  providerPaymentId: string;
  merchantOrderId: string;
  paymentToken: string;
  captureMode: 'manual' | 'automatic';
  currencyCode: string;
  status: SimulatorPaymentStatus;
  authorizedMinor: number;
  capturedMinor: number;
  refundedMinor: number;
  scenario: Record<string, unknown>;
  metadata: Record<string, unknown>;
  authorizationIdempotencyKey: string;
}

export interface UpdateSimulatorPaymentSnapshotInput {
  paymentId: string;
  status?: SimulatorPaymentStatus | undefined;
  authorizedMinor?: number | undefined;
  capturedMinor?: number | undefined;
  refundedMinor?: number | undefined;
}

export interface CreateOperationInput {
  paymentId: string;
  providerOperationId: string;
  idempotencyKey: string | null;
  operationType: 'authorize' | 'capture' | 'refund' | 'void' | 'webhook_dispatch';
  status: 'succeeded' | 'failed' | 'delivered';
  amountMinor: number;
  failureCode: string | null;
  failureMessage: string | null;
  metadata: Record<string, unknown>;
}

export interface CreateWebhookDeliveryInput {
  providerPaymentId: string;
  deliveryId: string;
  webhookType: WebhookType;
  callbackUrl: string | null;
  deliveryStatus: 'queued' | 'delivered' | 'failed';
  responseStatusCode: number | null;
  payload: Record<string, unknown>;
  headers: Record<string, unknown>;
}

export interface SimulatorRepository {
  createPayment(input: CreateSimulatorPaymentInput, client: PoolClient): Promise<SimulatorPaymentRecord>;
  findPaymentByAuthorizationIdempotency(
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<SimulatorPaymentRecord | null>;
  findPaymentByProviderPaymentIdForUpdate(
    providerPaymentId: string,
    client: PoolClient
  ): Promise<SimulatorPaymentRecord | null>;
  updatePaymentSnapshot(
    input: UpdateSimulatorPaymentSnapshotInput,
    client: PoolClient
  ): Promise<SimulatorPaymentRecord>;
  appendOperation(
    input: CreateOperationInput,
    client: PoolClient
  ): Promise<SimulatorOperationRecord>;
  findOperationByIdempotency(
    paymentId: string,
    operationType: SimulatorOperationRecord['operationType'],
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<SimulatorOperationRecord | null>;
  getPaymentDetail(
    providerPaymentId: string,
    client?: PoolClient
  ): Promise<SimulatorPaymentDetail | null>;
  createWebhookDelivery(
    input: CreateWebhookDeliveryInput,
    client: PoolClient
  ): Promise<WebhookDeliveryRecord>;
}

export interface AuditLogRepository {
  append(input: AuditLogInput, client?: PoolClient): Promise<void>;
}

export interface OutboxRepository {
  enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void>;
}
