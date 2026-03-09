import { describe, expect, it } from 'vitest';

import { buildWebhookSignatureHeader } from '../../src/infra/webhook-signing';

describe('buildWebhookSignatureHeader', () => {
  it('produces the expected timestamped signature format', () => {
    expect(buildWebhookSignatureHeader('secret', '{"ok":true}', 1_700_000_000)).toMatch(
      /^t=1700000000,v1=[a-f0-9]{64}$/
    );
  });
});
