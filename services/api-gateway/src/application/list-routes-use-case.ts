import type { RouteDefinition } from '../domain/models';

import type { ApplicationContext } from './context';

export class ListRoutesUseCase {
  public constructor(private readonly context: ApplicationContext) {}

  public async execute(): Promise<RouteDefinition[]> {
    return [...this.context.routeCatalog].sort((left, right) =>
      left.pathPrefix.localeCompare(right.pathPrefix)
    );
  }
}
