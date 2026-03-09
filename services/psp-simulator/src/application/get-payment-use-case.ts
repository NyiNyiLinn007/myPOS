import { notFound } from '../domain/errors';
import type { SimulatorPaymentDetail } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetPaymentInput {
  providerPaymentId: string;
}

export class GetPaymentUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetPaymentInput): Promise<SimulatorPaymentDetail> {
    const payment = await this.context.repositories.simulator.getPaymentDetail(input.providerPaymentId);

    if (!payment) {
      throw notFound('Simulated payment not found.');
    }

    return payment;
  }
}
