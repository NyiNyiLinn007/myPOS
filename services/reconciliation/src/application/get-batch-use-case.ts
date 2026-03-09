import { notFound } from '../domain/errors';
import type { ReconciliationBatchDetail, ReconciliationPrincipal } from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetBatchInput {
  batchId: string;
  principal: ReconciliationPrincipal;
}

export class GetBatchUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetBatchInput): Promise<ReconciliationBatchDetail> {
    const batch = await this.context.repositories.reconciliation.getBatchDetail(
      input.principal.tenantId,
      input.batchId
    );

    if (!batch) {
      throw notFound('Reconciliation batch not found.');
    }

    return batch;
  }
}
