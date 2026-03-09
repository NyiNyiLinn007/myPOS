import { conflict, notFound } from '../domain/errors';
import type { SimulatorOperationResponse } from '../domain/models';

import type { ApplicationContext } from './context';

export interface CapturePaymentInput {
  providerPaymentId: string;
  amountMinor: number;
  idempotencyKey: string;
  metadata?: Record<string, unknown> | undefined;
  actorId: string;
}

export class CapturePaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CapturePaymentInput): Promise<SimulatorOperationResponse> {
    return this.context.database.withTransaction(async (client) => {
      const payment = await this.context.repositories.simulator.findPaymentByProviderPaymentIdForUpdate(
        input.providerPaymentId,
        client
      );

      if (!payment) {
        throw notFound('Simulated payment not found.');
      }

      const existing = await this.context.repositories.simulator.findOperationByIdempotency(
        payment.id,
        'capture',
        input.idempotencyKey,
        client
      );

      if (existing) {
        return {
          authorizedMinor: payment.authorizedMinor,
          capturedMinor: payment.capturedMinor,
          failureCode: existing.failureCode,
          failureMessage: existing.failureMessage,
          providerOperationId: existing.providerOperationId,
          providerPaymentId: payment.providerPaymentId,
          rawResponse: { idempotent: true },
          refundedMinor: payment.refundedMinor,
          status: existing.status === 'failed' ? 'failed' : 'captured'
        };
      }

      if (!['authorized', 'captured'].includes(payment.status)) {
        throw conflict('Only authorized simulator payments can be captured.', 'payment_not_capturable');
      }

      const remaining = payment.authorizedMinor - payment.capturedMinor;

      if (input.amountMinor > remaining) {
        throw conflict('Capture amount exceeds the authorized total.', 'capture_exceeds_authorized');
      }

      const providerOperationId = `simop_cap_${payment.id.slice(0, 8)}`;

      if (payment.scenario.capture === 'fail') {
        await this.context.repositories.simulator.appendOperation(
          {
            amountMinor: input.amountMinor,
            failureCode: payment.scenario.failureCode,
            failureMessage: payment.scenario.failureMessage,
            idempotencyKey: input.idempotencyKey,
            metadata: input.metadata ?? {},
            operationType: 'capture',
            paymentId: payment.id,
            providerOperationId,
            status: 'failed'
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'capture',
          outcome: 'failure'
        });

        return {
          authorizedMinor: payment.authorizedMinor,
          capturedMinor: payment.capturedMinor,
          failureCode: payment.scenario.failureCode,
          failureMessage: payment.scenario.failureMessage,
          providerOperationId,
          providerPaymentId: payment.providerPaymentId,
          rawResponse: { scenario: payment.scenario },
          refundedMinor: payment.refundedMinor,
          status: 'failed'
        };
      }

      const capturedMinor = payment.capturedMinor + input.amountMinor;
      const status = capturedMinor >= payment.authorizedMinor ? 'captured' : 'authorized';

      await this.context.repositories.simulator.updatePaymentSnapshot(
        {
          capturedMinor,
          paymentId: payment.id,
          status
        },
        client
      );

      await this.context.repositories.simulator.appendOperation(
        {
          amountMinor: input.amountMinor,
          failureCode: null,
          failureMessage: null,
          idempotencyKey: input.idempotencyKey,
          metadata: input.metadata ?? {},
          operationType: 'capture',
          paymentId: payment.id,
          providerOperationId,
          status: 'succeeded'
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'psp.captured',
          actorId: input.actorId,
          actorType: 'service',
          aggregateId: payment.id,
          aggregateType: 'simulated_payment',
          ipAddress: null,
          payload: {
            amountMinor: input.amountMinor,
            providerPaymentId: payment.providerPaymentId
          },
          userAgent: null
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'capture',
        outcome: 'success'
      });

      return {
        authorizedMinor: payment.authorizedMinor,
        capturedMinor: input.amountMinor,
        failureCode: null,
        failureMessage: null,
        providerOperationId,
        providerPaymentId: payment.providerPaymentId,
        rawResponse: { status },
        refundedMinor: payment.refundedMinor,
        status: 'captured'
      };
    });
  }
}
