import { describe, expect, it } from 'vitest';

import { ListRoutesUseCase } from '../../src/application/list-routes-use-case';

import { createUnitTestContext } from '../helpers/fakes';

describe('ListRoutesUseCase', () => {
  it('returns the route catalog sorted by path prefix', async () => {
    const { context } = createUnitTestContext();

    const result = await new ListRoutesUseCase(context).execute();

    expect(result[0]?.pathPrefix).toBe('/api/v1/admin');
    expect(result.at(-1)?.pathPrefix).toBe('/api/v1/users');
  });
});
