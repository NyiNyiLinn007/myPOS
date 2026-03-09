import type { EdgeClientRecord } from '../domain/models';

import type { ApplicationContext } from './context';

export interface ListDevicesInput {
  client: EdgeClientRecord;
}

export class ListDevicesUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(input: ListDevicesInput) {
    await this.context.repositories.edgeConnector.touchClientLastUsed(input.client.id, new Date());
    return this.context.deviceRegistry.listDevices();
  }
}
