import { badRequest, unauthorized } from '../../domain/errors';
import type { AppConfig } from '../../config/env';
import type { NormalizedWebhookEvent } from '../../domain/models';

import type {
  ParseWebhookInput,
  PaymentProvider,
  ProviderAuthorizeInput,
  ProviderCaptureInput,
  ProviderOperationResult,
  ProviderRefundInput,
  ProviderVoidInput,
  RegisterTokenReferenceInput,
  RegisteredTokenReference
} from './contracts';
import { chargebackOutcomeFromUnknown } from './contracts';
import { verifyWebhookSignature } from './webhook-signing';

interface StripePaymentIntent {
  id: string;
  amount?: number;
  amount_received?: number;
  amount_capturable?: number;
  cancellation_reason?: string | null;
  last_payment_error?: {
    code?: string;
    message?: string;
  } | null;
  metadata?: Record<string, string>;
  status?: string;
}

interface StripeRefund {
  id: string;
  amount?: number;
  status?: string;
  payment_intent?: string | null;
  failure_reason?: string | null;
}

export class StripeProvider implements PaymentProvider {
  public readonly name = 'stripe' as const;

  public constructor(
    private readonly config: Pick<
      AppConfig,
      'outboundTimeoutMs' | 'stripeApiBaseUrl' | 'stripeSecretKey' | 'stripeWebhookSecret'
    >
  ) {}

  public async registerTokenReference(
    input: RegisterTokenReferenceInput
  ): Promise<RegisteredTokenReference> {
    if (!/^(pm|tok|src)_/.test(input.providerToken)) {
      throw badRequest('Stripe payment tokens must reference a tokenized payment method.', 'invalid_payment_token');
    }

    return {
      cardBrand: input.cardBrand ?? null,
      cardLast4: input.cardLast4 ?? null,
      customerReference: input.customerReference ?? null,
      expMonth: input.expMonth ?? null,
      expYear: input.expYear ?? null,
      provider: 'stripe',
      providerToken: input.providerToken,
      reusable: input.providerToken.startsWith('pm_')
    };
  }

  public async authorize(input: ProviderAuthorizeInput): Promise<ProviderOperationResult> {
    const payload = await this.request<StripePaymentIntent>('/v1/payment_intents', this.formData({
      amount: input.amountMinor,
      capture_method: input.captureMode === 'automatic' ? 'automatic' : 'manual',
      confirm: true,
      currency: input.currencyCode.toLowerCase(),
      payment_method: input.paymentToken.providerToken,
      ...metadataToForm(input.metadata),
      'metadata[orderId]': input.orderId
    }), input.idempotencyKey);

    return mapStripeIntent(payload);
  }

  public async capture(input: ProviderCaptureInput): Promise<ProviderOperationResult> {
    const payload = await this.request<StripePaymentIntent>(
      `/v1/payment_intents/${encodeURIComponent(input.providerPaymentId)}/capture`,
      this.formData({
        amount_to_capture: input.amountMinor,
        ...metadataToForm(input.metadata)
      }),
      input.idempotencyKey
    );

    return mapStripeIntent(payload);
  }

  public async refund(input: ProviderRefundInput): Promise<ProviderOperationResult> {
    const payload = await this.request<StripeRefund>('/v1/refunds', this.formData({
      amount: input.amountMinor,
      payment_intent: input.providerPaymentId,
      reason: input.reason ?? undefined,
      ...metadataToForm(input.metadata)
    }), input.idempotencyKey);

    return {
      authorizedMinor: 0,
      capturedMinor: 0,
      failureCode: payload.failure_reason ?? null,
      failureMessage: payload.failure_reason ?? null,
      providerOperationId: payload.id,
      providerPaymentId: payload.payment_intent ?? input.providerPaymentId,
      rawResponse: payload as unknown as Record<string, unknown>,
      refundedMinor: payload.amount ?? input.amountMinor,
      status: payload.status === 'failed' ? 'failed' : 'refunded'
    };
  }

  public async void(input: ProviderVoidInput): Promise<ProviderOperationResult> {
    const payload = await this.request<StripePaymentIntent>(
      `/v1/payment_intents/${encodeURIComponent(input.providerPaymentId)}/cancel`,
      this.formData({
        cancellation_reason: input.reason ?? 'requested_by_customer',
        ...metadataToForm(input.metadata)
      }),
      input.idempotencyKey
    );

    return {
      ...mapStripeIntent(payload),
      status: payload.status === 'canceled' ? 'voided' : 'failed'
    };
  }

  public async parseWebhook(input: ParseWebhookInput): Promise<NormalizedWebhookEvent> {
    verifyWebhookSignature(
      this.config.stripeWebhookSecret,
      input.payload,
      headerValue(input.headers, 'stripe-signature')
    );

    const payload = JSON.parse(input.payload) as {
      data?: { object?: Record<string, unknown> };
      id?: string;
      type?: string;
    };
    const eventType = payload.type ?? 'ignored';
    const object = payload.data?.object ?? {};

    return {
      amountMinor:
        typeof object.amount_received === 'number'
          ? object.amount_received
          : typeof object.amount === 'number'
            ? object.amount
            : null,
      chargebackOutcome:
        eventType === 'charge.dispute.closed'
          ? chargebackOutcomeFromUnknown(object.status)
          : null,
      deliveryId: payload.id ?? `evt_${Date.now()}`,
      eventType: normalizeStripeEventType(eventType),
      payload: object,
      providerPaymentId: extractStripeProviderPaymentId(eventType, object),
      totalRefundedMinor:
        typeof object.amount_refunded === 'number' ? object.amount_refunded : null
    };
  }

  private async request<T>(
    path: string,
    body: URLSearchParams,
    idempotencyKey: string
  ): Promise<T> {
    if (!this.config.stripeSecretKey) {
      throw badRequest('Stripe is not configured for this environment.', 'provider_not_configured');
    }

    const response = await fetch(new URL(path, this.config.stripeApiBaseUrl), {
      body,
      headers: {
        authorization: `Bearer ${this.config.stripeSecretKey}`,
        'content-type': 'application/x-www-form-urlencoded',
        'idempotency-key': idempotencyKey
      },
      method: 'POST',
      signal: AbortSignal.timeout(this.config.outboundTimeoutMs)
    });

    if (response.status === 401 || response.status === 403) {
      throw unauthorized('The configured Stripe credentials were rejected.');
    }

    if (!response.ok) {
      throw badRequest(`Stripe provider request failed with status ${response.status}.`, 'provider_request_failed');
    }

    return (await response.json()) as T;
  }

  private formData(input: Record<string, unknown>): URLSearchParams {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(input)) {
      if (value === undefined || value === null) {
        continue;
      }
      params.append(key, String(value));
    }

    return params;
  }
}

const mapStripeIntent = (payload: StripePaymentIntent): ProviderOperationResult => {
  const status =
    payload.status === 'succeeded'
      ? 'captured'
      : payload.status === 'requires_capture'
        ? 'authorized'
        : 'failed';

  return {
    authorizedMinor: payload.amount ?? 0,
    capturedMinor: payload.status === 'succeeded' ? payload.amount_received ?? payload.amount ?? 0 : 0,
    failureCode: payload.last_payment_error?.code ?? null,
    failureMessage: payload.last_payment_error?.message ?? null,
    providerOperationId: payload.id,
    providerPaymentId: payload.id,
    rawResponse: payload as unknown as Record<string, unknown>,
    refundedMinor: 0,
    status
  };
};

const metadataToForm = (metadata: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [`metadata[${key}]`, JSON.stringify(value)])
  );

const normalizeStripeEventType = (value: string): NormalizedWebhookEvent['eventType'] => {
  switch (value) {
    case 'payment_intent.succeeded':
      return 'payment.captured';
    case 'charge.refunded':
    case 'refund.updated':
      return 'payment.refunded';
    case 'payment_intent.canceled':
      return 'payment.voided';
    case 'charge.dispute.created':
      return 'chargeback.created';
    case 'charge.dispute.closed':
      return 'chargeback.closed';
    default:
      return 'ignored';
  }
};

const extractStripeProviderPaymentId = (eventType: string, payload: Record<string, unknown>): string | null => {
  if (typeof payload.payment_intent === 'string') {
    return payload.payment_intent;
  }

  if (eventType.startsWith('payment_intent.') && typeof payload.id === 'string') {
    return payload.id;
  }

  return null;
};

const headerValue = (
  headers: Record<string, string | string[] | undefined>,
  name: string
): string | undefined => {
  const value = headers[name] ?? headers[name.toLowerCase()];

  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
};
