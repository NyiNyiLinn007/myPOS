import { notFound } from '../domain/errors';
import type { PaymentDetail, PaymentsPrincipal } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetPaymentInput {
  principal: PaymentsPrincipal;
  paymentId: string;
}

export class GetPaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetPaymentInput): Promise<PaymentDetail> {
    const detail = await this.context.repositories.payments.getPaymentDetail(
      input.principal.tenantId,
      input.paymentId
    );

    if (!detail) {
      throw notFound('Payment not found.');
    }

    return detail;
  }
}
