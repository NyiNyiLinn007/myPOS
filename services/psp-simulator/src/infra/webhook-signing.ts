import { createHmac } from 'crypto';

export const buildWebhookSignatureHeader = (
  secret: string,
  payload: string,
  timestamp = Math.floor(Date.now() / 1_000)
): string => {
  const digest = createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');
  return `t=${timestamp},v1=${digest}`;
};
