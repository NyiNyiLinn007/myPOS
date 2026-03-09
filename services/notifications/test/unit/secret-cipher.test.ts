import { describe, expect, it } from 'vitest';

import { SecretCipher } from '../../src/infra/secret-cipher';

describe('SecretCipher', () => {
  it('encrypts and decrypts webhook secrets', () => {
    const cipher = new SecretCipher(Buffer.alloc(32, 9).toString('base64'));
    const encrypted = cipher.encrypt('super-secret-value');

    expect(encrypted).not.toBe('super-secret-value');
    expect(cipher.decrypt(encrypted)).toBe('super-secret-value');
  });

  it('rejects malformed ciphertext and missing configuration', () => {
    const configured = new SecretCipher(Buffer.alloc(32, 9).toString('base64'));
    const unconfigured = new SecretCipher(undefined);

    expect(() => configured.decrypt('invalid')).toThrow('malformed');
    expect(() => unconfigured.encrypt('secret')).toThrow('not configured');
  });
});
