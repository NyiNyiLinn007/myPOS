import { conflict, notFound } from '../domain/errors';
import type { SimulatorOperationResponse } from '../domain/models';

import type { ApplicationContext } from './context';

export interface VoidPaymentInput {
  providerPaymentId: string;
  idempotencyKey: string;
  reason?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
  actorId: string;
}

export class VoidPaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: VoidPaymentInput): Promise<SimulatorOperationResponse> {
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
        'void',
        input.idempotencyKey,
        client
      );

      if (existing || payment.status === 'voided') {
        return {
          authorizedMinor: payment.authorizedMinor,
          capturedMinor: payment.capturedMinor,
          failureCode: existing?.failureCode ?? null,
          failureMessage: existing?.failureMessage ?? null,
          providerOperationId: existing?.providerOperationId ?? `idempotent_${payment.id}`,
          providerPaymentId: payment.providerPaymentId,
          rawResponse: { idempotent: true },
          refundedMinor: payment.refundedMinor,
          status: payment.status === 'voided' ? 'voided' : 'failed'
        };
      }

      if (payment.status !== 'authorized' || payment.capturedMinor > 0) {
        throw conflict('Only uncaptured authorized payments can be voided.', 'payment_not_voidable');
      }

      const providerOperationId = `simop_void_${payment.id.slice(0, 8)}`;

      if (payment.scenario.void === 'fail') {
        await this.context.repositories.simulator.appendOperation(
          {
            amountMinor: payment.authorizedMinor,
            failureCode: payment.scenario.failureCode,
            failureMessage: payment.scenario.failureMessage,
            idempotencyKey: input.idempotencyKey,
            metadata: {
              ...(input.metadata ?? {}),
              reason: input.reason ?? null
            },
            operationType: 'void',
            paymentId: payment.id,
            providerOperationId,
            status: 'failed'
          },
          client
        );

        this.context.metrics.operationCounter.inc({
          operation: 'void',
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

      await this.context.repositories.simulator.updatePaymentSnapshot(
        {
          paymentId: payment.id,
          status: 'voided'
        },
        client
      );

      await this.context.repositories.simulator.appendOperation(
        {
          amountMinor: payment.authorizedMinor,
          failureCode: null,
          failureMessage: null,
          idempotencyKey: input.idempotencyKey,
          metadata: {
            ...(input.metadata ?? {}),
            reason: input.reason ?? null
          },
          operationType: 'void',
          paymentId: payment.id,
          providerOperationId,
          status: 'succeeded'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'void',
        outcome: 'success'
      });

      return {
        authorizedMinor: payment.authorizedMinor,
        capturedMinor: payment.capturedMinor,
        failureCode: null,
        failureMessage: null,
        providerOperationId,
        providerPaymentId: payment.providerPaymentId,
        rawResponse: { status: 'voided' },
        refundedMinor: payment.refundedMinor,
        status: 'voided'
      };
    });
  }
}
