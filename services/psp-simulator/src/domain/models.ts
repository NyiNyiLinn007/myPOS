export type SimulatorPaymentStatus =
  | 'authorized'
  | 'captured'
  | 'partially_refunded'
  | 'refunded'
  | 'voided'
  | 'failed';

export type SimulatorOperationType =
  | 'authorize'
  | 'capture'
  | 'refund'
  | 'void'
  | 'webhook_dispatch';

export type SimulatorOperationStatus = 'succeeded' | 'failed' | 'delivered';
export type CaptureMode = 'manual' | 'automatic';
export type WebhookType =
  | 'payment.captured'
  | 'payment.refunded'
  | 'payment.voided'
  | 'chargeback.created'
  | 'chargeback.closed';

export interface SimulationScenario {
  authorize: 'success' | 'fail';
  capture: 'success' | 'fail';
  refund: 'success' | 'fail';
  void: 'success' | 'fail';
  failureCode: string | null;
  failureMessage: string | null;
}

export interface SimulatorPaymentRecord {
  id: string;
  providerPaymentId: string;
  merchantOrderId: string;
  paymentToken: string;
  captureMode: CaptureMode;
  currencyCode: string;
  status: SimulatorPaymentStatus;
  authorizedMinor: number;
  capturedMinor: number;
  refundedMinor: number;
  scenario: SimulationScenario;
  metadata: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

export interface SimulatorOperationRecord {
  id: string;
  paymentId: string;
  providerOperationId: string;
  idempotencyKey: string | null;
  operationType: SimulatorOperationType;
  status: SimulatorOperationStatus;
  amountMinor: number;
  failureCode: string | null;
  failureMessage: string | null;
  metadata: Record<string, unknown>;
  createdAt: Date;
}

export interface WebhookDeliveryRecord {
  id: string;
  providerPaymentId: string;
  deliveryId: string;
  webhookType: WebhookType;
  callbackUrl: string | null;
  deliveryStatus: 'queued' | 'delivered' | 'failed';
  responseStatusCode: number | null;
  payload: Record<string, unknown>;
  headers: Record<string, unknown>;
  createdAt: Date;
}

export interface AuditLogInput {
  aggregateType: string;
  aggregateId: string | null;
  actorType: 'service' | 'system' | 'anonymous';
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

export interface SimulatorPaymentDetail extends SimulatorPaymentRecord {
  operations: SimulatorOperationRecord[];
}

export interface SimulatorOperationResponse {
  providerPaymentId: string;
  providerOperationId: string;
  status: 'authorized' | 'captured' | 'refunded' | 'voided' | 'failed';
  authorizedMinor: number;
  capturedMinor: number;
  refundedMinor: number;
  failureCode: string | null;
  failureMessage: string | null;
  rawResponse: Record<string, unknown>;
}

export const normalizeCurrencyCode = (value: string): string => value.trim().toUpperCase();

export const resolveScenario = (
  paymentToken: string,
  metadata: Record<string, unknown> = {}
): SimulationScenario => {
  const rawScenario = typeof metadata.simulationScenario === 'string' ? metadata.simulationScenario : null;

  if (rawScenario === 'authorize_fail' || paymentToken.includes('decline')) {
    return {
      authorize: 'fail',
      capture: 'success',
      failureCode: 'card_declined',
      failureMessage: 'Simulated authorization failure.',
      refund: 'success',
      void: 'success'
    };
  }

  if (rawScenario === 'capture_fail' || paymentToken.includes('capturefail')) {
    return {
      authorize: 'success',
      capture: 'fail',
      failureCode: 'capture_failed',
      failureMessage: 'Simulated capture failure.',
      refund: 'success',
      void: 'success'
    };
  }

  if (rawScenario === 'refund_fail' || paymentToken.includes('refundfail')) {
    return {
      authorize: 'success',
      capture: 'success',
      failureCode: 'refund_failed',
      failureMessage: 'Simulated refund failure.',
      refund: 'fail',
      void: 'success'
    };
  }

  if (rawScenario === 'void_fail' || paymentToken.includes('voidfail')) {
    return {
      authorize: 'success',
      capture: 'success',
      failureCode: 'void_failed',
      failureMessage: 'Simulated void failure.',
      refund: 'success',
      void: 'fail'
    };
  }

  return {
    authorize: 'success',
    capture: 'success',
    failureCode: null,
    failureMessage: null,
    refund: 'success',
    void: 'success'
  };
};

export const nextRefundStatus = (
  capturedMinor: number,
  refundedMinor: number
): SimulatorPaymentStatus =>
  refundedMinor >= capturedMinor ? 'refunded' : 'partially_refunded';
