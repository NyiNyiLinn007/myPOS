import { randomUUID } from 'crypto';

import type { CaptureMode, SimulatorOperationResponse } from '../domain/models';
import { normalizeCurrencyCode, resolveScenario } from '../domain/models';

import type { ApplicationContext } from './context';

export interface AuthorizePaymentInput {
  amountMinor: number;
  captureMode: CaptureMode;
  currencyCode: string;
  idempotencyKey: string;
  metadata?: Record<string, unknown> | undefined;
  orderId: string;
  paymentToken: string;
  actorId: string;
}

export class AuthorizePaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: AuthorizePaymentInput): Promise<SimulatorOperationResponse> {
    return this.context.database.withTransaction(async (client) => {
      const existing = await this.context.repositories.simulator.findPaymentByAuthorizationIdempotency(
        input.idempotencyKey,
        client
      );

      if (existing) {
        return {
          authorizedMinor: existing.authorizedMinor,
          capturedMinor: existing.capturedMinor,
          failureCode: existing.status === 'failed' ? existing.scenario.failureCode : null,
          failureMessage: existing.status === 'failed' ? existing.scenario.failureMessage : null,
          providerOperationId: `idempotent_${existing.id}`,
          providerPaymentId: existing.providerPaymentId,
          rawResponse: {
            idempotent: true,
            paymentId: existing.id
          },
          refundedMinor: existing.refundedMinor,
          status: existing.status === 'captured' ? 'captured' : existing.status === 'failed' ? 'failed' : 'authorized'
        };
      }

      const scenario = resolveScenario(input.paymentToken, input.metadata ?? {});
      const providerPaymentId = `simpay_${randomUUID()}`;
      const providerOperationId = `simop_${randomUUID()}`;
      const authorizedMinor = scenario.authorize === 'fail' ? 0 : input.amountMinor;
      const status =
        scenario.authorize === 'fail'
          ? 'failed'
          : input.captureMode === 'automatic'
            ? 'captured'
            : 'authorized';
      const capturedMinor = status === 'captured' ? input.amountMinor : 0;

      const payment = await this.context.repositories.simulator.createPayment(
        {
          authorizationIdempotencyKey: input.idempotencyKey,
          authorizedMinor,
          captureMode: input.captureMode,
          capturedMinor,
          currencyCode: normalizeCurrencyCode(input.currencyCode),
          merchantOrderId: input.orderId,
          metadata: input.metadata ?? {},
          paymentToken: input.paymentToken,
          providerPaymentId,
          refundedMinor: 0,
          scenario: scenario as unknown as Record<string, unknown>,
          status
        },
        client
      );

      await this.context.repositories.simulator.appendOperation(
        {
          amountMinor: input.amountMinor,
          failureCode: scenario.authorize === 'fail' ? scenario.failureCode : null,
          failureMessage: scenario.authorize === 'fail' ? scenario.failureMessage : null,
          idempotencyKey: input.idempotencyKey,
          metadata: input.metadata ?? {},
          operationType: 'authorize',
          paymentId: payment.id,
          providerOperationId,
          status: scenario.authorize === 'fail' ? 'failed' : 'succeeded'
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: scenario.authorize === 'fail' ? 'psp.authorization_failed' : 'psp.authorized',
          actorId: input.actorId,
          actorType: 'service',
          aggregateId: payment.id,
          aggregateType: 'simulated_payment',
          ipAddress: null,
          payload: {
            amountMinor: input.amountMinor,
            captureMode: input.captureMode,
            providerPaymentId
          },
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: payment.providerPaymentId,
          payload: {
            providerPaymentId: payment.providerPaymentId,
            status: payment.status
          },
          topic: 'psp-simulator.payment.authorized'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'authorize',
        outcome: scenario.authorize === 'fail' ? 'failure' : 'success'
      });

      return {
        authorizedMinor: payment.authorizedMinor,
        capturedMinor: payment.capturedMinor,
        failureCode: scenario.authorize === 'fail' ? scenario.failureCode : null,
        failureMessage: scenario.authorize === 'fail' ? scenario.failureMessage : null,
        providerOperationId,
        providerPaymentId: payment.providerPaymentId,
        rawResponse: {
          scenario,
          status: payment.status
        },
        refundedMinor: payment.refundedMinor,
        status: payment.status === 'captured' ? 'captured' : payment.status === 'failed' ? 'failed' : 'authorized'
      };
    });
  }
}
