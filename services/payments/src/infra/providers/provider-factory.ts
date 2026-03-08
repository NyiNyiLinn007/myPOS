import { badRequest } from '../../domain/errors';
import type { PaymentProviderName } from '../../domain/models';

import type { PaymentProvider } from './contracts';

export class PaymentProviderFactory {
  public constructor(private readonly providers: PaymentProvider[]) {}

  public resolve(providerName: string): PaymentProvider {
    const provider = this.providers.find((candidate) => candidate.name === providerName);

    if (!provider) {
      throw badRequest(`Unsupported payment provider: ${providerName}.`, 'unsupported_provider');
    }

    return provider;
  }

  public supportedProviders(): PaymentProviderName[] {
    return this.providers.map((provider) => provider.name);
  }
}
