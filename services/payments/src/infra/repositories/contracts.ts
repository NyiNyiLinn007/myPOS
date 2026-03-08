import type { PoolClient } from 'pg';

import type {
  AuditLogInput,
  OutboxEventInput,
  PaymentDetail,
  PaymentOperationRecord,
  PaymentOperationStatus,
  PaymentOperationType,
  PaymentProviderName,
  PaymentRecord,
  PaymentStatus,
  PaymentTokenRecord,
  ProviderWebhookEventRecord
} from '../../domain/models';

export interface CreatePaymentTokenInput {
  tenantId: string;
  provider: PaymentProviderName;
  providerToken: string;
  customerReference: string | null;
  reusable: boolean;
  cardBrand: string | null;
  cardLast4: string | null;
  expMonth: number | null;
  expYear: number | null;
  metadata: Record<string, unknown>;
  createdBy: string;
}

export interface CreatePaymentInput {
  tenantId: string;
  orderId: string;
  storeId: string;
  paymentTokenId: string;
  provider: PaymentProviderName;
  providerPaymentId: string;
  status: PaymentStatus;
  captureMode: 'manual' | 'automatic';
  currencyCode: string;
  authorizedMinor: number;
  capturedMinor: number;
  refundedMinor: number;
  lastFailureCode: string | null;
  lastFailureMessage: string | null;
  metadata: Record<string, unknown>;
  createdBy: string;
  authorizationIdempotencyKey: string;
}

export interface CreatePaymentOperationInput {
  paymentId: string;
  providerOperationId: string | null;
  idempotencyKey: string | null;
  operationType: PaymentOperationType;
  status: PaymentOperationStatus;
  amountMinor: number;
  failureCode: string | null;
  failureMessage: string | null;
  metadata: Record<string, unknown>;
}

export interface UpdatePaymentSnapshotInput {
  paymentId: string;
  status?: PaymentStatus | undefined;
  authorizedMinor?: number | undefined;
  capturedMinor?: number | undefined;
  refundedMinor?: number | undefined;
  lastFailureCode?: string | null | undefined;
  lastFailureMessage?: string | null | undefined;
}

export interface RecordWebhookDeliveryInput {
  provider: PaymentProviderName;
  deliveryId: string;
  eventType: string;
  payload: Record<string, unknown>;
}

export interface PaymentsRepository {
  createPaymentToken(input: CreatePaymentTokenInput, client?: PoolClient): Promise<PaymentTokenRecord>;
  getPaymentTokenById(
    tenantId: string,
    paymentTokenId: string,
    client?: PoolClient
  ): Promise<PaymentTokenRecord | null>;
  createPayment(input: CreatePaymentInput, client: PoolClient): Promise<PaymentRecord>;
  findPaymentByIdForUpdate(
    tenantId: string,
    paymentId: string,
    client: PoolClient
  ): Promise<PaymentRecord | null>;
  findPaymentByProviderPaymentId(
    provider: PaymentProviderName,
    providerPaymentId: string,
    client?: PoolClient
  ): Promise<PaymentRecord | null>;
  findPaymentByAuthorizationIdempotency(
    tenantId: string,
    provider: PaymentProviderName,
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<PaymentRecord | null>;
  updatePaymentSnapshot(input: UpdatePaymentSnapshotInput, client: PoolClient): Promise<PaymentRecord>;
  appendPaymentOperation(
    input: CreatePaymentOperationInput,
    client: PoolClient
  ): Promise<PaymentOperationRecord>;
  findPaymentOperationByIdempotency(
    paymentId: string,
    operationType: PaymentOperationType,
    idempotencyKey: string,
    client?: PoolClient
  ): Promise<PaymentOperationRecord | null>;
  getPaymentDetail(
    tenantId: string,
    paymentId: string,
    client?: PoolClient
  ): Promise<PaymentDetail | null>;
  hasWebhookDelivery(
    provider: PaymentProviderName,
    deliveryId: string,
    client?: PoolClient
  ): Promise<boolean>;
  recordWebhookDelivery(
    input: RecordWebhookDeliveryInput,
    client: PoolClient
  ): Promise<ProviderWebhookEventRecord>;
}

export interface AuditLogRepository {
  append(input: AuditLogInput, client?: PoolClient): Promise<void>;
}

export interface OutboxRepository {
  enqueue(input: OutboxEventInput, client?: PoolClient): Promise<void>;
}
