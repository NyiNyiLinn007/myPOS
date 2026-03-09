import { describe, expect, it } from 'vitest';

import {
  hasMatchingEventPattern,
  matchesEventPattern,
  normalizeEventPattern
} from '../../src/domain/models';

describe('notification domain helpers', () => {
  it('normalizes event patterns by trimming whitespace', () => {
    expect(normalizeEventPattern('  orders.created  ')).toBe('orders.created');
  });

  it('matches exact event names, wildcard prefixes, and catch-all patterns', () => {
    expect(matchesEventPattern('orders.created', 'orders.created')).toBe(true);
    expect(matchesEventPattern('orders.*', 'orders.created')).toBe(true);
    expect(matchesEventPattern('*', 'payments.captured')).toBe(true);
    expect(matchesEventPattern('orders.*', 'payments.captured')).toBe(false);
  });

  it('detects whether any configured pattern matches an event type', () => {
    expect(hasMatchingEventPattern(['inventory.*', 'orders.*'], 'orders.closed')).toBe(true);
    expect(hasMatchingEventPattern(['inventory.*'], 'orders.closed')).toBe(false);
  });
});
