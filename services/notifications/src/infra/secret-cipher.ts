import { createCipheriv, createDecipheriv, randomBytes } from 'crypto';

export class SecretCipher {
  private readonly key: Buffer | null;

  public constructor(keyBase64: string | undefined) {
    if (!keyBase64) {
      this.key = null;
      return;
    }

    const key = Buffer.from(keyBase64, 'base64');

    if (key.length !== 32) {
      throw new Error('NOTIFICATIONS_ENCRYPTION_KEY_BASE64 must decode to 32 bytes.');
    }

    this.key = key;
  }

  public isConfigured(): boolean {
    return this.key !== null;
  }

  public encrypt(plaintext: string): string {
    if (!this.key) {
      throw new Error('Notification secret encryption is not configured.');
    }

    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [iv, authTag, ciphertext].map((value) => value.toString('base64url')).join('.');
  }

  public decrypt(encrypted: string): string {
    if (!this.key) {
      throw new Error('Notification secret encryption is not configured.');
    }

    const [ivBase64, authTagBase64, ciphertextBase64] = encrypted.split('.');

    if (!ivBase64 || !authTagBase64 || !ciphertextBase64) {
      throw new Error('Encrypted notification secret is malformed.');
    }

    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(ivBase64, 'base64url')
    );
    decipher.setAuthTag(Buffer.from(authTagBase64, 'base64url'));

    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(ciphertextBase64, 'base64url')),
      decipher.final()
    ]);

    return plaintext.toString('utf8');
  }
}
