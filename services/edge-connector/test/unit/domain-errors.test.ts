import { describe, expect, it } from 'vitest';

import {
  DomainError,
  badRequest,
  conflict,
  forbidden,
  methodNotFound,
  notFound,
  unauthorized
} from '../../app/domain/errors';

describe('domain error helpers', () => {
  it('builds typed domain errors for common failure cases', () => {
    expect(badRequest('bad').statusCode).toBe(400);
    expect(unauthorized().statusCode).toBe(401);
    expect(forbidden().statusCode).toBe(403);
    expect(notFound('missing').statusCode).toBe(404);
    expect(methodNotFound().code).toBe('method_not_found');
    expect(conflict('duplicate').statusCode).toBe(409);
  });

  it('preserves detail and title fields', () => {
    const error = badRequest('printer missing paper');

    expect(error).toBeInstanceOf(DomainError);
    expect(error.message).toBe('printer missing paper');
    expect(error.title).toBe('Bad Request');
  });
});
