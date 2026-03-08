export type PaymentProviderName = 'stripe' | 'psp-sim';
export type CaptureMode = 'manual' | 'automatic';
export type ActorType = 'user' | 'service' | 'system' | 'anonymous';
export type PaymentStatus =
  | 'authorized'
  | 'captured'
  | 'partially_refunded'
  | 'refunded'
  | 'voided'
  | 'failed'
  | 'chargeback_pending'
  | 'chargeback_won'
  | 'chargeback_lost';
export type PaymentOperationType = 'authorize' | 'capture' | 'refund' | 'void' | 'webhook' | 'chargeback';
export type PaymentOperationStatus = 'succeeded' | 'failed' | 'received';
export type ChargebackOutcome = 'won' | 'lost';
export type WebhookEventType =
  | 'payment.captured'
  | 'payment.refunded'
  | 'payment.voided'
  | 'chargeback.created'
  | 'chargeback.closed'
  | 'ignored';

export interface PaymentsPrincipal {
  sub: string;
  tenantId: string;
  roles: string[];
  scopes: string[];
  tokenType: 'user' | 'service';
}

export interface PaymentTokenRecord {
  id: string;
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
  createdAt: Date;
  updatedAt: Date;
  revokedAt: Date | null;
}

export interface PaymentRecord {
  id: string;
  tenantId: string;
  orderId: string;
  storeId: string;
  paymentTokenId: string;
  provider: PaymentProviderName;
  providerPaymentId: string;
  status: PaymentStatus;
  captureMode: CaptureMode;
  currencyCode: string;
  authorizedMinor: number;
  capturedMinor: number;
  refundedMinor: number;
  lastFailureCode: string | null;
  lastFailureMessage: string | null;
  metadata: Record<string, unknown>;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaymentOperationRecord {
  id: string;
  paymentId: string;
  providerOperationId: string | null;
  idempotencyKey: string | null;
  operationType: PaymentOperationType;
  status: PaymentOperationStatus;
  amountMinor: number;
  failureCode: string | null;
  failureMessage: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface ProviderWebhookEventRecord {
  id: string;
  provider: PaymentProviderName;
  deliveryId: string;
  eventType: string;
  payload: Record<string, unknown>;
  createdAt: Date;
}

export interface PaymentDetail extends PaymentRecord {
  token: PaymentTokenRecord;
  operations: PaymentOperationRecord[];
}

export interface AuditLogInput {
  tenantId: string | null;
  aggregateType: string;
  aggregateId: string | null;
  actorType: ActorType;
  actorId: string | null;
  action: string;
  payload: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface OutboxEventInput {
  topic: string;
  eventKey: string;
  payload: Record<string, unknown>;
  headers?: Record<string, unknown>;
}

export interface NormalizedWebhookEvent {
  deliveryId: string;
  eventType: WebhookEventType;
  providerPaymentId: string | null;
  amountMinor: number | null;
  totalRefundedMinor: number | null;
  chargebackOutcome: ChargebackOutcome | null;
  payload: Record<string, unknown>;
}

export const supportedProviderNames: PaymentProviderName[] = ['stripe', 'psp-sim'];

export const normalizeCurrencyCode = (value: string): string => value.trim().toUpperCase();

export const deriveRefundStatus = (capturedMinor: number, refundedMinor: number): PaymentStatus =>
  refundedMinor >= capturedMinor ? 'refunded' : 'partially_refunded';
