import { randomUUID } from 'crypto';

import type { PoolClient } from 'pg';

import type { ApplicationContext } from '../../src/application/context';
import type {
  AuditLogInput,
  NormalizedWebhookEvent,
  PaymentDetail,
  PaymentOperationRecord,
  PaymentProviderName,
  PaymentRecord,
  PaymentTokenRecord,
  ProviderWebhookEventRecord
} from '../../src/domain/models';
import { PgDatabase } from '../../src/infra/database';
import { PaymentsMetrics } from '../../src/infra/metrics';
import { PaymentProviderFactory } from '../../src/infra/providers/provider-factory';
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
} from '../../src/infra/providers/contracts';
import type {
  AuditLogRepository,
  CreatePaymentInput,
  CreatePaymentOperationInput,
  CreatePaymentTokenInput,
  OutboxRepository,
  PaymentsRepository,
  RecordWebhookDeliveryInput,
  UpdatePaymentSnapshotInput
} from '../../src/infra/repositories/contracts';
import { TokenVerifier } from '../../src/infra/token-verifier';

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

interface StoredPaymentRecord extends PaymentRecord {
  authorizationIdempotencyKey: string;
}

export class InMemoryPaymentsRepository implements PaymentsRepository {
  public readonly tokens = new Map<string, PaymentTokenRecord>();
  public readonly payments = new Map<string, StoredPaymentRecord>();
  public readonly operations = new Map<string, PaymentOperationRecord[]>();
  public readonly webhooks = new Map<string, ProviderWebhookEventRecord>();

  public async createPaymentToken(input: CreatePaymentTokenInput): Promise<PaymentTokenRecord> {
    const token: PaymentTokenRecord = {
      cardBrand: input.cardBrand,
      cardLast4: input.cardLast4,
      createdAt: new Date(),
      createdBy: input.createdBy,
      customerReference: input.customerReference,
      expMonth: input.expMonth,
      expYear: input.expYear,
      id: randomUUID(),
      metadata: input.metadata,
      provider: input.provider,
      providerToken: input.providerToken,
      reusable: input.reusable,
      revokedAt: null,
      tenantId: input.tenantId,
      updatedAt: new Date()
    };

    this.tokens.set(token.id, structuredClone(token));
    return structuredClone(token);
  }

  public async getPaymentTokenById(
    tenantId: string,
    paymentTokenId: string
  ): Promise<PaymentTokenRecord | null> {
    const token = this.tokens.get(paymentTokenId);
    return token && token.tenantId === tenantId ? structuredClone(token) : null;
  }

  public async createPayment(input: CreatePaymentInput): Promise<PaymentRecord> {
    const payment: StoredPaymentRecord = {
      authorizedMinor: input.authorizedMinor,
      authorizationIdempotencyKey: input.authorizationIdempotencyKey,
      captureMode: input.captureMode,
      capturedMinor: input.capturedMinor,
      createdAt: new Date(),
      createdBy: input.createdBy,
      currencyCode: input.currencyCode,
      id: randomUUID(),
      lastFailureCode: input.lastFailureCode,
      lastFailureMessage: input.lastFailureMessage,
      metadata: input.metadata,
      orderId: input.orderId,
      paymentTokenId: input.paymentTokenId,
      provider: input.provider,
      providerPaymentId: input.providerPaymentId,
      refundedMinor: input.refundedMinor,
      status: input.status,
      storeId: input.storeId,
      tenantId: input.tenantId,
      updatedAt: new Date()
    };

    this.payments.set(payment.id, structuredClone(payment));
    this.operations.set(payment.id, []);
    return clonePayment(payment);
  }

  public async findPaymentByIdForUpdate(
    tenantId: string,
    paymentId: string
  ): Promise<PaymentRecord | null> {
    const payment = this.payments.get(paymentId);
    return payment && payment.tenantId === tenantId ? clonePayment(payment) : null;
  }

  public async findPaymentByProviderPaymentId(
    provider: PaymentProviderName,
    providerPaymentId: string
  ): Promise<PaymentRecord | null> {
    const payment = [...this.payments.values()].find(
      (candidate) =>
        candidate.provider === provider && candidate.providerPaymentId === providerPaymentId
    );

    return payment ? clonePayment(payment) : null;
  }

  public async findPaymentByAuthorizationIdempotency(
    tenantId: string,
    provider: PaymentProviderName,
    idempotencyKey: string
  ): Promise<PaymentRecord | null> {
    const payment = [...this.payments.values()].find(
      (candidate) =>
        candidate.tenantId === tenantId &&
        candidate.provider === provider &&
        candidate.authorizationIdempotencyKey === idempotencyKey
    );

    return payment ? clonePayment(payment) : null;
  }

  public async updatePaymentSnapshot(input: UpdatePaymentSnapshotInput): Promise<PaymentRecord> {
    const payment = this.payments.get(input.paymentId);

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
    if (input.lastFailureCode !== undefined) {
      payment.lastFailureCode = input.lastFailureCode;
    }
    if (input.lastFailureMessage !== undefined) {
      payment.lastFailureMessage = input.lastFailureMessage;
    }
    payment.updatedAt = new Date();

    return clonePayment(payment);
  }

  public async appendPaymentOperation(
    input: CreatePaymentOperationInput
  ): Promise<PaymentOperationRecord> {
    const operation: PaymentOperationRecord = {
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

  public async findPaymentOperationByIdempotency(
    paymentId: string,
    operationType: PaymentOperationRecord['operationType'],
    idempotencyKey: string
  ): Promise<PaymentOperationRecord | null> {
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
    tenantId: string,
    paymentId: string
  ): Promise<PaymentDetail | null> {
    const payment = this.payments.get(paymentId);

    if (!payment || payment.tenantId !== tenantId) {
      return null;
    }

    const token = this.tokens.get(payment.paymentTokenId);

    if (!token) {
      return null;
    }

    return {
      ...clonePayment(payment),
      operations: structuredClone(this.operations.get(payment.id) ?? []),
      token: structuredClone(token)
    };
  }

  public async hasWebhookDelivery(
    provider: PaymentProviderName,
    deliveryId: string
  ): Promise<boolean> {
    return this.webhooks.has(`${provider}:${deliveryId}`);
  }

  public async recordWebhookDelivery(
    input: RecordWebhookDeliveryInput
  ): Promise<ProviderWebhookEventRecord> {
    const event: ProviderWebhookEventRecord = {
      createdAt: new Date(),
      deliveryId: input.deliveryId,
      eventType: input.eventType,
      id: randomUUID(),
      payload: input.payload,
      provider: input.provider
    };

    this.webhooks.set(`${input.provider}:${input.deliveryId}`, structuredClone(event));
    return structuredClone(event);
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

export class FakePaymentProvider implements PaymentProvider {
  public readonly authorizeCalls: ProviderAuthorizeInput[] = [];
  public readonly captureCalls: ProviderCaptureInput[] = [];
  public readonly refundCalls: ProviderRefundInput[] = [];
  public readonly voidCalls: ProviderVoidInput[] = [];
  public readonly registerTokenCalls: RegisterTokenReferenceInput[] = [];
  public readonly parseWebhookCalls: ParseWebhookInput[] = [];

  public authorizeResult: ProviderOperationResult = {
    authorizedMinor: 5_350,
    capturedMinor: 0,
    failureCode: null,
    failureMessage: null,
    providerOperationId: 'provider-op-authorize',
    providerPaymentId: 'provider-payment-1',
    rawResponse: { status: 'authorized' },
    refundedMinor: 0,
    status: 'authorized'
  };

  public captureResult: ProviderOperationResult = {
    authorizedMinor: 5_350,
    capturedMinor: 5_350,
    failureCode: null,
    failureMessage: null,
    providerOperationId: 'provider-op-capture',
    providerPaymentId: 'provider-payment-1',
    rawResponse: { status: 'captured' },
    refundedMinor: 0,
    status: 'captured'
  };

  public refundResult: ProviderOperationResult = {
    authorizedMinor: 0,
    capturedMinor: 0,
    failureCode: null,
    failureMessage: null,
    providerOperationId: 'provider-op-refund',
    providerPaymentId: 'provider-payment-1',
    rawResponse: { status: 'refunded' },
    refundedMinor: 1_000,
    status: 'refunded'
  };

  public voidResult: ProviderOperationResult = {
    authorizedMinor: 0,
    capturedMinor: 0,
    failureCode: null,
    failureMessage: null,
    providerOperationId: 'provider-op-void',
    providerPaymentId: 'provider-payment-1',
    rawResponse: { status: 'voided' },
    refundedMinor: 0,
    status: 'voided'
  };

  public webhookEvent: NormalizedWebhookEvent = {
    amountMinor: 5_350,
    chargebackOutcome: null,
    deliveryId: 'delivery-1',
    eventType: 'payment.captured',
    payload: { example: true },
    providerPaymentId: 'provider-payment-1',
    totalRefundedMinor: null
  };

  public constructor(public readonly name: PaymentProviderName) {}

  public async registerTokenReference(
    input: RegisterTokenReferenceInput
  ): Promise<RegisteredTokenReference> {
    this.registerTokenCalls.push(structuredClone(input));

    return {
      cardBrand: input.cardBrand ?? (this.name === 'stripe' ? 'Visa' : 'SIMULATED'),
      cardLast4: input.cardLast4 ?? '4242',
      customerReference: input.customerReference ?? null,
      expMonth: input.expMonth ?? 12,
      expYear: input.expYear ?? 2030,
      provider: this.name,
      providerToken: input.providerToken,
      reusable: true
    };
  }

  public async authorize(input: ProviderAuthorizeInput): Promise<ProviderOperationResult> {
    this.authorizeCalls.push(structuredClone(input));
    return structuredClone(this.authorizeResult);
  }

  public async capture(input: ProviderCaptureInput): Promise<ProviderOperationResult> {
    this.captureCalls.push(structuredClone(input));
    return structuredClone(this.captureResult);
  }

  public async refund(input: ProviderRefundInput): Promise<ProviderOperationResult> {
    this.refundCalls.push(structuredClone(input));
    return structuredClone(this.refundResult);
  }

  public async void(input: ProviderVoidInput): Promise<ProviderOperationResult> {
    this.voidCalls.push(structuredClone(input));
    return structuredClone(this.voidResult);
  }

  public async parseWebhook(input: ParseWebhookInput): Promise<NormalizedWebhookEvent> {
    this.parseWebhookCalls.push(structuredClone(input));
    return structuredClone(this.webhookEvent);
  }
}

export interface PaymentsUnitTestContext {
  context: ApplicationContext;
  payments: InMemoryPaymentsRepository;
  auditLogs: InMemoryAuditLogRepository;
  outbox: InMemoryOutboxRepository;
  simulatorProvider: FakePaymentProvider;
  stripeProvider: FakePaymentProvider;
}

export const createUnitTestContext = (): PaymentsUnitTestContext => {
  const config = createTestConfig();
  const payments = new InMemoryPaymentsRepository();
  const auditLogs = new InMemoryAuditLogRepository();
  const outbox = new InMemoryOutboxRepository();
  const simulatorProvider = new FakePaymentProvider('psp-sim');
  const stripeProvider = new FakePaymentProvider('stripe');

  return {
    auditLogs,
    context: {
      config,
      database: new FakeDatabase() as unknown as PgDatabase,
      metrics: new PaymentsMetrics(),
      providerFactory: new PaymentProviderFactory([simulatorProvider, stripeProvider]),
      repositories: {
        auditLogs,
        outbox,
        payments
      },
      tokenVerifier: new TokenVerifier(config)
    },
    outbox,
    payments,
    simulatorProvider,
    stripeProvider
  };
};

const clonePayment = (payment: StoredPaymentRecord): PaymentRecord => ({
  authorizedMinor: payment.authorizedMinor,
  captureMode: payment.captureMode,
  capturedMinor: payment.capturedMinor,
  createdAt: payment.createdAt,
  createdBy: payment.createdBy,
  currencyCode: payment.currencyCode,
  id: payment.id,
  lastFailureCode: payment.lastFailureCode,
  lastFailureMessage: payment.lastFailureMessage,
  metadata: structuredClone(payment.metadata),
  orderId: payment.orderId,
  paymentTokenId: payment.paymentTokenId,
  provider: payment.provider,
  providerPaymentId: payment.providerPaymentId,
  refundedMinor: payment.refundedMinor,
  status: payment.status,
  storeId: payment.storeId,
  tenantId: payment.tenantId,
  updatedAt: payment.updatedAt
});
