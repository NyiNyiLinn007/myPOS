import { createHmac } from 'crypto';

import { describe, expect, it } from 'vitest';

import { buildWebhookSignatureHeader } from '../../src/infra/webhook-signing';

describe('buildWebhookSignatureHeader', () => {
  it('builds the expected timestamped HMAC header', () => {
    const payload = JSON.stringify({ event: 'orders.created' });
    const header = buildWebhookSignatureHeader('test-secret', payload, 1_700_000_000);
    const digest = createHmac('sha256', 'test-secret')
      .update(`1700000000.${payload}`)
      .digest('hex');

    expect(header).toBe(`t=1700000000,v1=${digest}`);
  });
});
