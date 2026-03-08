import { conflict } from '../domain/errors';
import { normalizeCode } from '../domain/models';
import { isUniqueViolation } from '../infra/postgres-errors';

import type { CatalogPrincipal, TaxRateRecord } from '../domain/models';
import type { ApplicationContext } from './context';

export interface CreateTaxRateInput {
  principal: CatalogPrincipal;
  code: string;
  name: string;
  rateBps: number;
  jurisdiction: string | null;
  inclusive: boolean;
}

export class CreateTaxRateUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: CreateTaxRateInput): Promise<TaxRateRecord> {
    try {
      return await this.context.database.withTransaction(async (client) => {
        const taxRate = await this.context.repositories.catalog.createTaxRate(
          {
            code: normalizeCode(input.code),
            inclusive: input.inclusive,
            jurisdiction: input.jurisdiction,
            name: input.name.trim(),
            rateBps: input.rateBps,
            tenantId: input.principal.tenantId
          },
          client
        );

        await this.context.repositories.outbox.enqueue(
          {
            eventKey: taxRate.id,
            payload: {
              code: taxRate.code,
              rateBps: taxRate.rateBps,
              taxRateId: taxRate.id,
              tenantId: taxRate.tenantId
            },
            topic: 'catalog.tax_rate.created'
          },
          client
        );

        return taxRate;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('A tax rate with this code already exists for the tenant.', 'tax_rate_exists');
      }
      throw error;
    }
  }
}
