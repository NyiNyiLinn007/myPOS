import type {
  CaptureMode,
  ChargebackOutcome,
  NormalizedWebhookEvent,
  PaymentProviderName
} from '../../domain/models';

export interface RegisteredTokenReference {
  provider: PaymentProviderName;
  providerToken: string;
  customerReference: string | null;
  reusable: boolean;
  cardBrand: string | null;
  cardLast4: string | null;
  expMonth: number | null;
  expYear: number | null;
}

export interface RegisterTokenReferenceInput {
  providerToken: string;
  customerReference?: string | undefined;
  cardBrand?: string | undefined;
  cardLast4?: string | undefined;
  expMonth?: number | undefined;
  expYear?: number | undefined;
}

export interface ProviderAuthorizeInput {
  amountMinor: number;
  captureMode: CaptureMode;
  currencyCode: string;
  idempotencyKey: string;
  metadata: Record<string, unknown>;
  orderId: string;
  paymentToken: RegisteredTokenReference;
}

export interface ProviderCaptureInput {
  amountMinor: number;
  currencyCode: string;
  idempotencyKey: string;
  metadata: Record<string, unknown>;
  providerPaymentId: string;
}

export interface ProviderRefundInput {
  amountMinor: number;
  currencyCode: string;
  idempotencyKey: string;
  metadata: Record<string, unknown>;
  providerPaymentId: string;
  reason?: string | undefined;
}

export interface ProviderVoidInput {
  idempotencyKey: string;
  metadata: Record<string, unknown>;
  providerPaymentId: string;
  reason?: string | undefined;
}

export interface ProviderOperationResult {
  providerPaymentId: string;
  providerOperationId: string | null;
  status: 'authorized' | 'captured' | 'refunded' | 'voided' | 'failed';
  authorizedMinor: number;
  capturedMinor: number;
  refundedMinor: number;
  failureCode: string | null;
  failureMessage: string | null;
  rawResponse: Record<string, unknown>;
}

export interface ParseWebhookInput {
  headers: Record<string, string | string[] | undefined>;
  payload: string;
}

export interface PaymentProvider {
  readonly name: PaymentProviderName;

  registerTokenReference(input: RegisterTokenReferenceInput): Promise<RegisteredTokenReference>;
  authorize(input: ProviderAuthorizeInput): Promise<ProviderOperationResult>;
  capture(input: ProviderCaptureInput): Promise<ProviderOperationResult>;
  refund(input: ProviderRefundInput): Promise<ProviderOperationResult>;
  void(input: ProviderVoidInput): Promise<ProviderOperationResult>;
  parseWebhook(input: ParseWebhookInput): Promise<NormalizedWebhookEvent>;
}

export const chargebackOutcomeFromUnknown = (value: unknown): ChargebackOutcome | null => {
  if (value === 'won' || value === 'lost') {
    return value;
  }

  return null;
};
