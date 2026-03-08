import { createHmac, timingSafeEqual } from 'crypto';

import { unauthorized } from '../../domain/errors';

const parseHeader = (header: string): { timestamp: string; signature: string } => {
  const parts = header.split(',').map((part) => part.trim());
  const timestamp = parts.find((part) => part.startsWith('t='))?.slice(2);
  const signature = parts.find((part) => part.startsWith('v1='))?.slice(3);

  if (!timestamp || !signature) {
    throw unauthorized('Webhook signature header is malformed.');
  }

  return { signature, timestamp };
};

const computeDigest = (secret: string, timestamp: string, payload: string): string =>
  createHmac('sha256', secret).update(`${timestamp}.${payload}`).digest('hex');

export const buildWebhookSignatureHeader = (
  secret: string,
  payload: string,
  timestamp = Math.floor(Date.now() / 1_000)
): string => `t=${timestamp},v1=${computeDigest(secret, String(timestamp), payload)}`;

export const verifyWebhookSignature = (
  secret: string | undefined,
  payload: string,
  headerValue: string | undefined,
  nowMs = Date.now(),
  toleranceSeconds = 300
): void => {
  if (!secret) {
    return;
  }

  if (!headerValue) {
    throw unauthorized('A webhook signature header is required.');
  }

  const { signature, timestamp } = parseHeader(headerValue);
  const ageSeconds = Math.abs(nowMs / 1_000 - Number(timestamp));

  if (!Number.isFinite(ageSeconds) || ageSeconds > toleranceSeconds) {
    throw unauthorized('Webhook signature timestamp is outside the allowed tolerance.');
  }

  const expected = Buffer.from(computeDigest(secret, timestamp, payload), 'utf8');
  const actual = Buffer.from(signature, 'utf8');

  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    throw unauthorized('Webhook signature verification failed.');
  }
};
