import { describe, expect, it, vi } from 'vitest';

import type { SaleDraft, SaleReceipt, SyncAction } from '../../src/app/types';
import {
  createCompleteSaleAction,
  createRefreshCatalogAction,
  flushSyncActions,
  sortSyncActions
} from '../../src/offline/sync-queue';

const saleDraft: SaleDraft = {
  clientSaleId: 'sale-1',
  currencyCode: 'USD',
  lines: [],
  note: 'note',
  paymentProvider: 'psp-sim',
  paymentToken: 'sim_tok_pos_ui',
  store: {
    code: 'YGN-01',
    currencyCodes: ['USD'],
    id: 'store-1',
    name: 'Flagship',
    regionLabel: 'Downtown'
  }
};

const receipt: SaleReceipt = {
  clientSaleId: 'sale-1',
  createdAt: '2026-03-09T00:00:00.000Z',
  currencyCode: 'USD',
  id: 'receipt-1',
  lines: [],
  note: 'note',
  orderId: null,
  orderNumber: 'QUEUED-SALE',
  paymentId: null,
  paymentStatus: 'queued',
  provider: 'psp-sim',
  providerPaymentId: null,
  status: 'queued',
  storeId: 'store-1',
  storeName: 'Flagship',
  subtotalMinor: 0,
  syncState: 'pending',
  taxMinor: 0,
  totalMinor: 0
};

describe('sync queue helpers', () => {
  it('creates a queued sale action', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('44444444-4444-4444-4444-444444444444');

    expect(createCompleteSaleAction(saleDraft, receipt)).toMatchObject({
      id: '44444444-4444-4444-4444-444444444444',
      payload: {
        receiptId: 'receipt-1',
        sale: saleDraft
      },
      type: 'complete-sale'
    });
  });

  it('creates a catalog refresh action', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('55555555-5555-5555-5555-555555555555');

    expect(
      createRefreshCatalogAction({
        barcode: '',
        currencyCode: 'MMK',
        q: 'tea',
        storeId: 'store-1'
      })
    ).toMatchObject({
      id: '55555555-5555-5555-5555-555555555555',
      type: 'refresh-catalog'
    });
  });

  it('sorts actions by creation time', () => {
    const actions = [
      { createdAt: '2026-03-09T09:00:00.000Z', id: 'b' },
      { createdAt: '2026-03-09T08:00:00.000Z', id: 'a' }
    ] as SyncAction[];

    expect(sortSyncActions(actions).map((action) => action.id)).toEqual(['a', 'b']);
  });

  it('flushes actions and preserves failures for retry', async () => {
    const actions = [
      {
        attempts: 0,
        createdAt: '2026-03-09T08:00:00.000Z',
        id: 'a',
        lastError: null,
        payload: {
          barcode: '',
          currencyCode: 'USD',
          q: '',
          storeId: 'store-1'
        },
        type: 'refresh-catalog'
      },
      {
        attempts: 0,
        createdAt: '2026-03-09T09:00:00.000Z',
        id: 'b',
        lastError: null,
        payload: {
          receiptId: 'receipt-1',
          sale: saleDraft
        },
        type: 'complete-sale'
      }
    ] as SyncAction[];

    const result = await flushSyncActions(actions, async (action) => {
      if (action.id === 'b') {
        throw new Error('network down');
      }
    });

    expect(result.succeeded.map((action) => action.id)).toEqual(['a']);
    expect(result.failed[0]).toMatchObject({
      attempts: 1,
      id: 'b',
      lastError: 'network down'
    });
  });
});
