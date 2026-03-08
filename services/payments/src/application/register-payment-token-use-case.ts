import type { PaymentTokenRecord, PaymentsPrincipal } from '../domain/models';

import { actorTypeFromPrincipal, type ApplicationContext } from './context';

export interface RegisterPaymentTokenInput {
  principal: PaymentsPrincipal;
  provider: 'stripe' | 'psp-sim';
  providerToken: string;
  customerReference?: string | undefined;
  cardBrand?: string | undefined;
  cardLast4?: string | undefined;
  expMonth?: number | undefined;
  expYear?: number | undefined;
  metadata?: Record<string, unknown> | undefined;
}

export class RegisterPaymentTokenUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: RegisterPaymentTokenInput): Promise<PaymentTokenRecord> {
    const provider = this.context.providerFactory.resolve(input.provider);
    const registered = await provider.registerTokenReference({
      cardBrand: input.cardBrand,
      cardLast4: input.cardLast4,
      customerReference: input.customerReference,
      expMonth: input.expMonth,
      expYear: input.expYear,
      providerToken: input.providerToken
    });

    return this.context.database.withTransaction(async (client) => {
      const token = await this.context.repositories.payments.createPaymentToken(
        {
          cardBrand: registered.cardBrand,
          cardLast4: registered.cardLast4,
          createdBy: input.principal.sub,
          customerReference: registered.customerReference,
          expMonth: registered.expMonth,
          expYear: registered.expYear,
          metadata: input.metadata ?? {},
          provider: registered.provider,
          providerToken: registered.providerToken,
          reusable: registered.reusable,
          tenantId: input.principal.tenantId
        },
        client
      );

      await this.context.repositories.auditLogs.append(
        {
          action: 'payment_token.registered',
          actorId: input.principal.sub,
          actorType: actorTypeFromPrincipal(input.principal),
          aggregateId: token.id,
          aggregateType: 'payment_token',
          ipAddress: null,
          payload: {
            cardBrand: token.cardBrand,
            cardLast4: token.cardLast4,
            customerReference: token.customerReference,
            provider: token.provider,
            reusable: token.reusable
          },
          tenantId: token.tenantId,
          userAgent: null
        },
        client
      );

      await this.context.repositories.outbox.enqueue(
        {
          eventKey: token.id,
          payload: {
            paymentTokenId: token.id,
            provider: token.provider,
            tenantId: token.tenantId
          },
          topic: 'payments.token.registered'
        },
        client
      );

      this.context.metrics.operationCounter.inc({
        operation: 'tokenize',
        outcome: 'success',
        provider: token.provider
      });

      return token;
    });
  }
}
