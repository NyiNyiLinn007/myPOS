import { conflict, notFound } from '../domain/errors';
import type { PaymentDetail, PaymentsPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface CapturePaymentInput {
  principal: PaymentsPrincipal;
  paymentId: string;
  amountMinor: number;
  idempotencyKey: string;
  metadata?: Record<string, unknown> | undefined;
}

export class CapturePaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CapturePaymentInput): Promise<PaymentDetail> {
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
        'capture',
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

      if (!['authorized', 'captured'].includes(payment.status)) {
        throw conflict('Only authorized payments can be captured.', 'payment_not_capturable');
      }

      const remaining = payment.authorizedMinor - payment.capturedMinor;

      if (input.amountMinor > remaining) {
        throw conflict('Capture amount exceeds the authorized total.', 'capture_exceeds_authorized');
      }

      const provider = this.context.providerFactory.resolve(payment.provider);
      const result = await provider.capture({
        amountMinor: input.amountMinor,
        currencyCode: payment.currencyCode,
        idempotencyKey: input.idempotencyKey,
        metadata: input.metadata ?? {},
        providerPaymentId: payment.providerPaymentId
      });

      await this.context.repositories.payments.appendPaymentOperation(
        {
          amountMinor: input.amountMinor,
          failureCode: result.failureCode,
          failureMessage: result.failureMessage,
          idempotencyKey: input.idempotencyKey,
          metadata: result.rawResponse,
          operationType: 'capture',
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
            action: 'payment.capture_failed',
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            aggregateId: payment.id,
            aggregateType: 'payment',
            ipAddress: null,
            payload: {
              amountMinor: input.amountMinor,
              provider: payment.provider,
              providerPaymentId: payment.providerPaymentId
            },
            tenantId: payment.tenantId,
            userAgent: null
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'capture',
          outcome: 'failure',
          provider: payment.provider
        });
      } else {
        const capturedMinor = payment.capturedMinor + input.amountMinor;
        const status = capturedMinor >= payment.authorizedMinor ? 'captured' : 'authorized';

        await this.context.repositories.payments.updatePaymentSnapshot(
          {
            capturedMinor,
            lastFailureCode: null,
            lastFailureMessage: null,
            paymentId: payment.id,
            status
          },
          client
        );

        await this.context.repositories.auditLogs.append(
          {
            action: 'payment.captured',
            actorId: input.principal.sub,
            actorType: actorTypeFromPrincipal(input.principal),
            aggregateId: payment.id,
            aggregateType: 'payment',
            ipAddress: null,
            payload: {
              amountMinor: input.amountMinor,
              provider: payment.provider,
              providerPaymentId: payment.providerPaymentId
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
            topic: 'payments.payment.captured'
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'capture',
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
        throw new Error('Captured payment could not be loaded.');
      }

      return detail;
    });
  }
}
