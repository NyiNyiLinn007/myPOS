import { describe, expect, it } from 'vitest';

import { createRequireApiKey } from '../../src/http/api-key-middleware';
import { DomainError } from '../../src/domain/errors';

import { createUnitTestContext } from '../helpers/fakes';

describe('createRequireApiKey', () => {
  it('accepts matching api keys and dev mode without a key', async () => {
    const fixture = createUnitTestContext();
    const handler = createRequireApiKey(fixture.context) as unknown as (
      request: unknown,
      reply: unknown,
      done: unknown
    ) => Promise<void>;

    await expect(
      handler(
        {
          headers: {
            'x-api-key': 'sim-api-key'
          }
        } as never,
        {} as never,
        (() => undefined) as never
      )
    ).resolves.toBeUndefined();

    fixture.context.config.simulatorApiKey = undefined;

    await expect(
      handler(
        {
          headers: {}
        } as never,
        {} as never,
        (() => undefined) as never
      )
    ).resolves.toBeUndefined();
  });

  it('rejects missing or invalid api keys when required', async () => {
    const fixture = createUnitTestContext();
    fixture.context.config.allowInsecureDevAuth = false;
    const handler = createRequireApiKey(fixture.context) as unknown as (
      request: unknown,
      reply: unknown,
      done: unknown
    ) => Promise<void>;

    await expect(
      handler(
        {
          headers: {
            'x-api-key': 'wrong'
          }
        } as never,
        {} as never,
        (() => undefined) as never
      )
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('still rejects requests without a configured header when a simulator api key exists', async () => {
    const fixture = createUnitTestContext();
    const handler = createRequireApiKey(fixture.context) as unknown as (
      request: unknown,
      reply: unknown,
      done: unknown
    ) => Promise<void>;

    await expect(
      handler(
        {
          headers: {}
        } as never,
        {} as never,
        (() => undefined) as never
      )
    ).rejects.toBeInstanceOf(DomainError);

    fixture.context.config.simulatorApiKey = undefined;
    fixture.context.config.allowInsecureDevAuth = false;

    await expect(
      handler(
        {
          headers: {}
        } as never,
        {} as never,
        (() => undefined) as never
      )
    ).rejects.toBeInstanceOf(DomainError);
  });
});
