import { describe, expect, it } from 'vitest';

import {
  nextRefundStatus,
  normalizeCurrencyCode,
  resolveScenario
} from '../../src/domain/models';

describe('domain model helpers', () => {
  it('normalizes currency codes for persisted records', () => {
    expect(normalizeCurrencyCode(' mmk ')).toBe('MMK');
  });

  it('resolves the default success scenario when no failure markers are provided', () => {
    expect(resolveScenario('sim_tok_123')).toMatchObject({
      authorize: 'success',
      capture: 'success',
      refund: 'success',
      void: 'success'
    });
  });

  it('resolves authorization failures from metadata', () => {
    expect(resolveScenario('sim_tok_123', { simulationScenario: 'authorize_fail' })).toMatchObject({
      authorize: 'fail',
      failureCode: 'card_declined'
    });
  });

  it('resolves capture failures from metadata', () => {
    expect(resolveScenario('sim_tok_123', { simulationScenario: 'capture_fail' })).toMatchObject({
      capture: 'fail',
      failureCode: 'capture_failed'
    });
  });

  it('resolves refund failures from metadata', () => {
    expect(resolveScenario('sim_tok_123', { simulationScenario: 'refund_fail' })).toMatchObject({
      failureCode: 'refund_failed',
      refund: 'fail'
    });
  });

  it('resolves void failures from metadata', () => {
    expect(resolveScenario('sim_tok_123', { simulationScenario: 'void_fail' })).toMatchObject({
      failureCode: 'void_failed',
      void: 'fail'
    });
  });

  it('derives partial and full refund statuses from totals', () => {
    expect(nextRefundStatus(2_000, 500)).toBe('partially_refunded');
    expect(nextRefundStatus(2_000, 2_000)).toBe('refunded');
  });
});
