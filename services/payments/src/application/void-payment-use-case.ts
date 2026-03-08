import { conflict, notFound } from '../domain/errors';
import type { PaymentDetail, PaymentsPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface VoidPaymentInput {
  principal: PaymentsPrincipal;
  paymentId: string;
  idempotencyKey: string;
  reason?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export class VoidPaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: VoidPaymentInput): Promise<PaymentDetail> {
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
        'void',
        input.idempotencyKey,
        client
      );

      if (existing || payment.status === 'voided') {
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

      if (payment.status !== 'authorized' || payment.capturedMinor > 0) {
        throw conflict('Only uncaptured authorized payments can be voided.', 'payment_not_voidable');
      }

      const provider = this.context.providerFactory.resolve(payment.provider);
      const result = await provider.void({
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
          amountMinor: payment.authorizedMinor - payment.capturedMinor,
          failureCode: result.failureCode,
          failureMessage: result.failureMessage,
          idempotencyKey: input.idempotencyKey,
          metadata: result.rawResponse,
          operationType: 'void',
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
            action: 'payment.void_failed',
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            aggregateId: payment.id,
            aggregateType: 'payment',
            ipAddress: null,
            payload: {
              provider: payment.provider,
              providerPaymentId: payment.providerPaymentId,
              reason: input.reason ?? null
            },
            tenantId: payment.tenantId,
            userAgent: null
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'void',
          outcome: 'failure',
          provider: payment.provider
        });
      } else {
        await this.context.repositories.payments.updatePaymentSnapshot(
          {
            lastFailureCode: null,
            lastFailureMessage: null,
            paymentId: payment.id,
            status: 'voided'
          },
          client
        );

        await this.context.repositories.auditLogs.append(
          {
            action: 'payment.voided',
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            aggregateId: payment.id,
            aggregateType: 'payment',
            ipAddress: null,
            payload: {
              provider: payment.provider,
              providerPaymentId: payment.providerPaymentId,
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
              orderId: payment.orderId,
              paymentId: payment.id,
              provider: payment.provider,
              tenantId: payment.tenantId
            },
            topic: 'payments.payment.voided'
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'void',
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
        throw new Error('Voided payment could not be loaded.');
      }

      return detail;
    });
  }
}
