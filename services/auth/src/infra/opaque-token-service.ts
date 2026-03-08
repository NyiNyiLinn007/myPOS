import { createHmac, randomBytes } from 'crypto';

export class OpaqueTokenService {
  public constructor(private readonly secret: string) {}

  public generate(): string {
    return randomBytes(48).toString('base64url');
  }

  public fingerprint(token: string): string {
    return createHmac('sha256', this.secret).update(token).digest('hex');
  }
}
