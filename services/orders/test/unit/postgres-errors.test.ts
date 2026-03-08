import { describe, expect, it } from 'vitest';

import { isUniqueViolation } from '../../src/infra/postgres-errors';

describe('isUniqueViolation', () => {
  it('returns true for postgres unique-constraint errors', () => {
    expect(isUniqueViolation({ code: '23505' })).toBe(true);
  });

  it('returns false for non-unique and non-object errors', () => {
    expect(isUniqueViolation({ code: '22001' })).toBe(false);
    expect(isUniqueViolation('23505')).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
