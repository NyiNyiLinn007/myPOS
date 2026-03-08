import { conflict, notFound } from '../domain/errors';
import { deriveRefundStatus, type PaymentDetail, type PaymentsPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface RefundPaymentInput {
  principal: PaymentsPrincipal;
  paymentId: string;
  amountMinor: number;
  idempotencyKey: string;
  reason?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export class RefundPaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RefundPaymentInput): Promise<PaymentDetail> {
    return this.context.database.withTransaction(async (client) => {
      const payment = await this.context.repositories.payments.findPaymentByIdForUpdate(
        input.principal.tenantId,
        input.paymentId,
        client
      );

      if (!payment) {
        throw notFound('Payment not found.');
      }

      const existing = await this.context.repositories.payments.findPaymentOperationByIdempotency(
        payment.id,
        'refund',
        input.idempotencyKey,
        client
      );

      if (existing) {
        const detail = await this.context.repositories.payments.getPaymentDetail(
          input.principal.tenantId,
          payment.id,
          client
        );

        if (!detail) {
          throw notFound('Payment not found.');
        }

        return detail;
      }

      if (!['captured', 'partially_refunded', 'refunded'].includes(payment.status)) {
        throw conflict('Only captured payments can be refunded.', 'payment_not_refundable');
      }

      const remaining = payment.capturedMinor - payment.refundedMinor;

      if (remaining <= 0 || input.amountMinor > remaining) {
        throw conflict('Refund amount exceeds the captured balance.', 'refund_exceeds_capture');
      }

      const provider = this.context.providerFactory.resolve(payment.provider);
      const result = await provider.refund({
        amountMinor: input.amountMinor,
        currencyCode: payment.currencyCode,
        idempotencyKey: input.idempotencyKey,
        metadata: {
          ...(input.metadata ?? {}),
          reason: input.reason ?? null
        },
        providerPaymentId: payment.providerPaymentId,
        reason: input.reason
      });

      await this.context.repositories.payments.appendPaymentOperation(
        {
          amountMinor: input.amountMinor,
          failureCode: result.failureCode,
          failureMessage: result.failureMessage,
          idempotencyKey: input.idempotencyKey,
          metadata: result.rawResponse,
          operationType: 'refund',
          paymentId: payment.id,
          providerOperationId: result.providerOperationId,
          status: result.status === 'failed' ? 'failed' : 'succeeded'
        },
        client
      );

      if (result.status === 'failed') {
        await this.context.repositories.payments.updatePaymentSnapshot(
          {
            lastFailureCode: result.failureCode,
            lastFailureMessage: result.failureMessage,
            paymentId: payment.id
          },
          client
        );

        await this.context.repositories.auditLogs.append(
          {
            action: 'payment.refund_failed',
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            aggregateId: payment.id,
            aggregateType: 'payment',
            ipAddress: null,
            payload: {
              amountMinor: input.amountMinor,
              provider: payment.provider,
              reason: input.reason ?? null
            },
            tenantId: payment.tenantId,
            userAgent: null
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'refund',
          outcome: 'failure',
          provider: payment.provider
        });
      } else {
        const refundedMinor = payment.refundedMinor + input.amountMinor;
        const status = deriveRefundStatus(payment.capturedMinor, refundedMinor);

        await this.context.repositories.payments.updatePaymentSnapshot(
          {
            lastFailureCode: null,
            lastFailureMessage: null,
            paymentId: payment.id,
            refundedMinor,
            status
          },
          client
        );

        await this.context.repositories.auditLogs.append(
          {
            action: 'payment.refunded',
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            aggregateId: payment.id,
            aggregateType: 'payment',
            ipAddress: null,
            payload: {
              amountMinor: input.amountMinor,
              provider: payment.provider,
              reason: input.reason ?? null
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
              tenantId: payment.tenantId
            },
            topic: 'payments.payment.refunded'
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'refund',
          outcome: 'success',
          provider: payment.provider
        });
      }

      const detail = await this.context.repositories.payments.getPaymentDetail(
        input.principal.tenantId,
        payment.id,
        client
      );

      if (!detail) {
        throw new Error('Refunded payment could not be loaded.');
      }

      return detail;
    });
  }
}
