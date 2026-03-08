import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'crypto';

import { badRequest } from '../domain/errors';

const HASH_BYTES = 64;
const DEFAULT_COST = {
  N: 16_384,
  p: 1,
  r: 8
} as const;

const deriveScrypt = async (
  password: string,
  salt: string,
  options: {
    N: number;
    p: number;
    r: number;
  }
): Promise<Buffer> =>
  new Promise<Buffer>((resolve, reject) => {
    scryptCallback(password, salt, HASH_BYTES, options, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }

      resolve(derivedKey as Buffer);
    });
  });

export class PasswordService {
  public async hash(password: string): Promise<string> {
    if (password.length < 12) {
      throw badRequest('Passwords must be at least 12 characters long.', 'weak_password');
    }

    const salt = randomBytes(16).toString('base64url');
    const derivedKey = await deriveScrypt(password, salt, DEFAULT_COST);

    return [
      'scrypt',
      DEFAULT_COST.N.toString(),
      DEFAULT_COST.r.toString(),
      DEFAULT_COST.p.toString(),
      salt,
      derivedKey.toString('base64url')
    ].join('$');
  }

  public async verify(password: string, encodedHash: string): Promise<boolean> {
    const [algorithm, n, r, p, salt, expectedHash] = encodedHash.split('$');

    if (
      algorithm !== 'scrypt' ||
      !n ||
      !r ||
      !p ||
      !salt ||
      !expectedHash
    ) {
      return false;
    }

    const derivedKey = await deriveScrypt(password, salt, {
      N: Number(n),
      p: Number(p),
      r: Number(r)
    });

    const expectedBuffer = Buffer.from(expectedHash, 'base64url');

    if (expectedBuffer.byteLength !== derivedKey.byteLength) {
      return false;
    }

    return timingSafeEqual(expectedBuffer, derivedKey);
  }
}
