import {
  buildSummaryAggregate,
  type ReconciliationPrincipal,
  type ReconciliationSummaryReport
} from '../domain/models';

import type { ApplicationContext } from './context';

export interface GetReconciliationSummaryInput {
  dateFrom: string;
  dateTo: string;
  storeId?: string | undefined;
  principal: ReconciliationPrincipal;
}

export class GetReconciliationSummaryUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: GetReconciliationSummaryInput): Promise<ReconciliationSummaryReport> {
    const items = await this.context.repositories.reconciliation.listBatchSummaries(
      input.principal.tenantId,
      {
        dateFrom: input.dateFrom,
        dateTo: input.dateTo,
        storeId: input.storeId
      }
    );

    return {
      items,
      totals: buildSummaryAggregate(items)
    };
  }
}
