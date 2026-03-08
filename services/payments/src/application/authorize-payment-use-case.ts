import { conflict, notFound } from '../domain/errors';
import type { CaptureMode, PaymentDetail, PaymentsPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface AuthorizePaymentInput {
  principal: PaymentsPrincipal;
  provider: 'stripe' | 'psp-sim';
  orderId: string;
  storeId: string;
  paymentTokenId: string;
  currencyCode: string;
  amountMinor: number;
  captureMode: CaptureMode;
  idempotencyKey: string;
  metadata?: Record<string, unknown> | undefined;
}

export class AuthorizePaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: AuthorizePaymentInput): Promise<PaymentDetail> {
    const provider = this.context.providerFactory.resolve(input.provider);

    return this.context.database.withTransaction(async (client) => {
      const existing = await this.context.repositories.payments.findPaymentByAuthorizationIdempotency(
        input.principal.tenantId,
        input.provider,
        input.idempotencyKey,
        client
      );

      if (existing) {
        const detail = await this.context.repositories.payments.getPaymentDetail(
          input.principal.tenantId,
          existing.id,
          client
        );

        if (!detail) {
          throw notFound('Payment not found.');
        }

        return detail;
      }

      const token = await this.context.repositories.payments.getPaymentTokenById(
        input.principal.tenantId,
        input.paymentTokenId,
        client
      );

      if (!token) {
        throw notFound('Payment token not found.');
      }

      if (token.revokedAt) {
        throw conflict('Revoked payment tokens cannot be used.', 'payment_token_revoked');
      }

      if (token.provider !== input.provider) {
        throw conflict('The selected payment token belongs to a different provider.', 'provider_mismatch');
      }

      const result = await provider.authorize({
        amountMinor: input.amountMinor,
        captureMode: input.captureMode,
        currencyCode: input.currencyCode,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata ?? {},
        orderId: input.orderId,
        paymentToken: {
          cardBrand: token.cardBrand,
          cardLast4: token.cardLast4,
          customerReference: token.customerReference,
          expMonth: token.expMonth,
          expYear: token.expYear,
          provider: token.provider,
          providerToken: token.providerToken,
          reusable: token.reusable
        }
      });

      const payment = await this.context.repositories.payments.createPayment(
        {
          authorizationIdempotencyKey: input.idempotencyKey,
          authorizedMinor: result.authorizedMinor || input.amountMinor,
          captureMode: input.captureMode,
          capturedMinor: result.status === 'captured' ? result.capturedMinor || input.amountMinor : 0,
          createdBy: input.principal.sub,
          currencyCode: input.currencyCode,
          lastFailureCode: result.failureCode,
          lastFailureMessage: result.failureMessage,
          metadata: {
            ...(input.metadata ?? {}),
            providerResponse: result.rawResponse
          },
          orderId: input.orderId,
          paymentTokenId: token.id,
          provider: input.provider,
          providerPaymentId: result.providerPaymentId,
          refundedMinor: 0,
          status: result.status === 'captured' ? 'captured' : result.status === 'authorized' ? 'authorized' : 'failed',
          storeId: input.storeId,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.payments.appendPaymentOperation(
        {
          amountMinor: input.amountMinor,
          failureCode: result.failureCode,
          failureMessage: result.failureMessage,
          idempotencyKey: input.idempotencyKey,
          metadata: result.rawResponse,
          operationType: 'authorize',
          paymentId: payment.id,
          providerOperationId: result.providerOperationId,
          status: result.status === 'failed' ? 'failed' : 'succeeded'
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: result.status === 'failed' ? 'payment.authorization_failed' : 'payment.authorized',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: payment.id,
          aggregateType: 'payment',
          ipAddress: null,
          payload: {
            amountMinor: input.amountMinor,
            orderId: payment.orderId,
            provider: payment.provider,
            providerPaymentId: payment.providerPaymentId,
            status: payment.status
          },
          tenantId: payment.tenantId,
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: payment.id,
          payload: {
            amountMinor: input.amountMinor,
            orderId: payment.orderId,
            paymentId: payment.id,
            provider: payment.provider,
            status: payment.status,
            tenantId: payment.tenantId
          },
          topic:
            payment.status === 'failed'
              ? 'payments.payment.failed'
              : payment.status === 'captured'
                ? 'payments.payment.captured'
                : 'payments.payment.authorized'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'authorize',
        outcome: payment.status === 'failed' ? 'failure' : 'success',
        provider: payment.provider
      });

      const detail = await this.context.repositories.payments.getPaymentDetail(
        input.principal.tenantId,
        payment.id,
        client
      );

      if (!detail) {
        throw new Error('Authorized payment could not be loaded.');
      }

      return detail;
    });
  }
}
