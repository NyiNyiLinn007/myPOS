import { describe, expect, it } from 'vitest';

import { LocalTokenService } from '../../app/infra/local-token-service';

import { createTestConfig } from '../helpers/base-config';

describe('LocalTokenService', () => {
  it('verifies pairing codes using constant-length digests', () => {
    const service = new LocalTokenService(createTestConfig());

    expect(service.verifyPairingCode('local-pairing-code-change-me')).toBe(true);
    expect(service.verifyPairingCode('wrong-code')).toBe(false);
  });

  it('issues random tokens and stable hashes', () => {
    const service = new LocalTokenService(createTestConfig());
    const first = service.issueToken('edge_client');
    const second = service.issueToken('edge_client');

    expect(first.plainText).not.toBe(second.plainText);
    expect(service.hashToken(first.plainText)).toBe(first.tokenHash);
  });
});
