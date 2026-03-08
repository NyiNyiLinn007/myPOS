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

interface SimulatorResponse {
  providerPaymentId: string;
  providerOperationId?: string | null;
  status: 'authorized' | 'captured' | 'refunded' | 'voided' | 'failed';
  authorizedMinor?: number;
  capturedMinor?: number;
  refundedMinor?: number;
  failureCode?: string | null;
  failureMessage?: string | null;
  rawResponse?: Record<string, unknown>;
}

export class SimulatorProvider implements PaymentProvider {
  public readonly name = 'psp-sim' as const;

  public constructor(
    private readonly config: Pick<
      AppConfig,
      'outboundTimeoutMs' | 'simulatorApiKey' | 'simulatorBaseUrl' | 'simulatorWebhookSecret'
    >
  ) {}

  public async registerTokenReference(
    input: RegisterTokenReferenceInput
  ): Promise<RegisteredTokenReference> {
    if (!input.providerToken.startsWith('sim_')) {
      throw badRequest('Simulator payment tokens must begin with sim_.', 'invalid_payment_token');
    }

    return {
      cardBrand: input.cardBrand ?? 'SIMULATED',
      cardLast4: input.cardLast4 ?? '4242',
      customerReference: input.customerReference ?? null,
      expMonth: input.expMonth ?? 12,
      expYear: input.expYear ?? new Date().getUTCFullYear() + 2,
      provider: 'psp-sim',
      providerToken: input.providerToken,
      reusable: true
    };
  }

  public async authorize(input: ProviderAuthorizeInput): Promise<ProviderOperationResult> {
    return this.request('/api/v1/payments/authorize', {
      amountMinor: input.amountMinor,
      captureMode: input.captureMode,
      currencyCode: input.currencyCode,
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata,
      orderId: input.orderId,
      paymentToken: input.paymentToken.providerToken
    });
  }

  public async capture(input: ProviderCaptureInput): Promise<ProviderOperationResult> {
    return this.request(`/api/v1/payments/${encodeURIComponent(input.providerPaymentId)}/capture`, {
      amountMinor: input.amountMinor,
      currencyCode: input.currencyCode,
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata
    });
  }

  public async refund(input: ProviderRefundInput): Promise<ProviderOperationResult> {
    return this.request(`/api/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refunds`, {
      amountMinor: input.amountMinor,
      currencyCode: input.currencyCode,
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata,
      reason: input.reason ?? null
    });
  }

  public async void(input: ProviderVoidInput): Promise<ProviderOperationResult> {
    return this.request(`/api/v1/payments/${encodeURIComponent(input.providerPaymentId)}/void`, {
      idempotencyKey: input.idempotencyKey,
      metadata: input.metadata,
      reason: input.reason ?? null
    });
  }

  public async parseWebhook(input: ParseWebhookInput): Promise<NormalizedWebhookEvent> {
    verifyWebhookSignature(
      this.config.simulatorWebhookSecret,
      input.payload,
      headerValue(input.headers, 'x-simulator-signature')
    );

    const payload = JSON.parse(input.payload) as Record<string, unknown>;
    const eventType = typeof payload.type === 'string' ? payload.type : 'ignored';

    return {
      amountMinor: typeof payload.amountMinor === 'number' ? payload.amountMinor : null,
      chargebackOutcome: chargebackOutcomeFromUnknown(payload.outcome),
      deliveryId: typeof payload.deliveryId === 'string' ? payload.deliveryId : cryptoRandomId(),
      eventType: isNormalizedEventType(eventType) ? eventType : 'ignored',
      payload,
      providerPaymentId:
        typeof payload.providerPaymentId === 'string' ? payload.providerPaymentId : null,
      totalRefundedMinor:
        typeof payload.totalRefundedMinor === 'number' ? payload.totalRefundedMinor : null
    };
  }

  private async request(path: string, body: Record<string, unknown>): Promise<ProviderOperationResult> {
    const response = await fetch(new URL(path, this.config.simulatorBaseUrl), {
      body: JSON.stringify(body),
      headers: {
        'content-type': 'application/json',
        ...(this.config.simulatorApiKey ? { 'x-api-key': this.config.simulatorApiKey } : {})
      },
      method: 'POST',
      signal: AbortSignal.timeout(this.config.outboundTimeoutMs)
    });

    if (response.status === 401 || response.status === 403) {
      throw unauthorized('The configured simulator credentials were rejected.');
    }

    if (!response.ok) {
      throw badRequest(`Simulator provider request failed with status ${response.status}.`, 'provider_request_failed');
    }

    const payload = (await response.json()) as SimulatorResponse;

    return {
      authorizedMinor: payload.authorizedMinor ?? 0,
      capturedMinor: payload.capturedMinor ?? 0,
      failureCode: payload.failureCode ?? null,
      failureMessage: payload.failureMessage ?? null,
      providerOperationId: payload.providerOperationId ?? null,
      providerPaymentId: payload.providerPaymentId,
      rawResponse: payload.rawResponse ?? (payload as unknown as Record<string, unknown>),
      refundedMinor: payload.refundedMinor ?? 0,
      status: payload.status
    };
  }
}

const isNormalizedEventType = (value: string): value is NormalizedWebhookEvent['eventType'] =>
  [
    'payment.captured',
    'payment.refunded',
    'payment.voided',
    'chargeback.created',
    'chargeback.closed',
    'ignored'
  ].includes(value);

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

const cryptoRandomId = (): string => Math.random().toString(36).slice(2, 10);
