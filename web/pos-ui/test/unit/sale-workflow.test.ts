import { describe, expect, it, vi } from 'vitest';

import type { SaleDraft } from '../../src/app/types';
import { buildQueuedReceipt, SaleWorkflowService } from '../../src/services/sale-workflow';

const saleDraft: SaleDraft = {
  clientSaleId: 'sale-1',
  currencyCode: 'USD',
  lines: [
    {
      barcode: '8010001000012',
      currencyCode: 'USD',
      lineId: 'line-1',
      metadata: {},
      name: 'Demo Item',
      productId: 'product-1',
      quantity: 2,
      sku: 'SKU-1',
      taxRateBps: 500,
      unitPriceMinor: 1250
    }
  ],
  note: 'Window seat',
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

describe('SaleWorkflowService', () => {
  it('builds queued receipts for offline checkout', () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('22222222-2222-2222-2222-222222222222');

    expect(buildQueuedReceipt(saleDraft)).toMatchObject({
      id: '22222222-2222-2222-2222-222222222222',
      orderId: null,
      paymentStatus: 'queued',
      status: 'queued',
      syncState: 'pending',
      totalMinor: 2625
    });
  });

  it('orchestrates order creation, payment capture, and receipt creation', async () => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue('33333333-3333-3333-3333-333333333333');

    const gateway = {
      authorizePayment: vi.fn().mockResolvedValue({
        id: 'payment-1',
        providerPaymentId: 'provider-1',
        status: 'authorized'
      }),
      capturePayment: vi.fn().mockResolvedValue({
        id: 'payment-1',
        providerPaymentId: 'provider-1',
        status: 'captured'
      }),
      createOrder: vi.fn().mockResolvedValue({
        id: 'order-1',
        orderNumber: 'ORD-1001'
      }),
      recordOrderAuthorization: vi.fn().mockResolvedValue({
        id: 'order-1',
        orderNumber: 'ORD-1001'
      }),
      recordOrderCapture: vi.fn().mockResolvedValue({
        id: 'order-1',
        orderNumber: 'ORD-1001'
      }),
      registerPaymentToken: vi.fn().mockResolvedValue({
        id: 'token-1'
      }),
      replaceOrderLines: vi.fn().mockResolvedValue(undefined),
      submitOrder: vi.fn().mockResolvedValue(undefined)
    };

    const workflow = new SaleWorkflowService(gateway);
    const receipt = await workflow.completeSale(saleDraft);

    expect(gateway.createOrder).toHaveBeenCalledOnce();
    expect(gateway.registerPaymentToken).toHaveBeenCalledWith({
      provider: 'psp-sim',
      providerToken: 'sim_tok_pos_ui'
    });
    expect(gateway.capturePayment).toHaveBeenCalledWith('payment-1', {
      amountMinor: 2625,
      idempotencyKey: 'sale-1-capture'
    });
    expect(receipt).toMatchObject({
      orderId: 'order-1',
      orderNumber: 'ORD-1001',
      paymentId: 'payment-1',
      paymentStatus: 'captured',
      status: 'completed',
      totalMinor: 2625
    });
  });

  it('rejects empty sales before making gateway calls', async () => {
    const workflow = new SaleWorkflowService({
      authorizePayment: vi.fn(),
      capturePayment: vi.fn(),
      createOrder: vi.fn(),
      recordOrderAuthorization: vi.fn(),
      recordOrderCapture: vi.fn(),
      registerPaymentToken: vi.fn(),
      replaceOrderLines: vi.fn(),
      submitOrder: vi.fn()
    });

    await expect(
      workflow.completeSale({
        ...saleDraft,
        lines: []
      })
    ).rejects.toThrow('A sale requires at least one cart line.');
  });
});
