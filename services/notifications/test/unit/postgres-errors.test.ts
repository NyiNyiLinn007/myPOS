import { describe, expect, it } from 'vitest';

import { isUniqueViolation } from '../../src/infra/postgres-errors';

describe('isUniqueViolation', () => {
  it('returns true for postgres unique constraint violations', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
  });

  it('returns false for other values', () => {
    expect(isUniqueViolation({ code: '22001' })).toBe(false);
    expect(isUniqueViolation(new Error('boom'))).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
