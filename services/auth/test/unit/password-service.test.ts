import { describe, expect, it } from 'vitest';

import { PasswordService } from '../../src/infra/password-service';
import { DomainError } from '../../src/domain/errors';

describe('PasswordService', () => {
  it('hashes and verifies a password', async () => {
    const service = new PasswordService();
    const hash = await service.hash('correct horse battery staple');

    await expect(service.verify('correct horse battery staple', hash)).resolves.toBe(true);
  });

  it('returns false for an incorrect password', async () => {
    const service = new PasswordService();
    const hash = await service.hash('correct horse battery staple');

    await expect(service.verify('wrong password value', hash)).resolves.toBe(false);
  });

  it('rejects passwords shorter than twelve characters', async () => {
    const service = new PasswordService();

    await expect(service.hash('too-short')).rejects.toBeInstanceOf(DomainError);
  });

  it('returns false for malformed hashes', async () => {
    const service = new PasswordService();

    await expect(service.verify('correct horse battery staple', 'invalid-format')).resolves.toBe(false);
  });

  it('returns false when the stored hash length is invalid', async () => {
    const service = new PasswordService();
    const hash = await service.hash('correct horse battery staple');
    const tampered = `${hash}abc`;

    await expect(service.verify('correct horse battery staple', tampered)).resolves.toBe(false);
  });
});
