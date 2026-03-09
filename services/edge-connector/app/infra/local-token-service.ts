import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

import type { AppConfig } from '../config/env';

export class LocalTokenService {
  private readonly pairingCode: string;
  private readonly pepper: string;

  public constructor(config: Pick<AppConfig, 'pairingCode' | 'tokenPepper'>) {
    this.pairingCode = config.pairingCode;
    this.pepper = config.tokenPepper;
  }

  public verifyPairingCode(candidate: string): boolean {
    const left = createHash('sha256').update(candidate).digest();
    const right = createHash('sha256').update(this.pairingCode).digest();
    return timingSafeEqual(left, right);
  }

  public hashToken(token: string): string {
    return createHmac('sha256', this.pepper).update(token).digest('hex');
  }

  public issueToken(prefix: string): { plainText: string; tokenHash: string } {
    const plainText = `${prefix}_${randomBytes(24).toString('base64url')}`;
    return {
      plainText,
      tokenHash: this.hashToken(plainText)
    };
  }
}
