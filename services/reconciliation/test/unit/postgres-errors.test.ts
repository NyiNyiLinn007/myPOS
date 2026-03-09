import { describe, expect, it } from 'vitest';

import { isUniqueViolation } from '../../src/infra/postgres-errors';

describe('isUniqueViolation', () => {
  it('recognizes postgres unique violations', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
  });

  it('rejects unrelated errors', () => {
    expect(isUniqueViolation({ code: '22001' })).toBe(false);
    expect(isUniqueViolation(new Error('boom'))).toBe(false);
  });
});
