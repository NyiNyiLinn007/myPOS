import { expect, test } from '@playwright/test';

test('completes a sale through mocked gateway APIs', async ({ page }) => {
  await page.addInitScript(() => {
    const originalFetch = window.fetch.bind(window);

    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.toString()
            : input.url;
      const url = new URL(requestUrl, window.location.origin);
      const method =
        init?.method?.toUpperCase() ??
        (typeof input === 'string' || input instanceof URL ? 'GET' : input.method.toUpperCase());

      if (!url.pathname.startsWith('/api/v1') && !url.pathname.includes('/api/v1/')) {
        return originalFetch(input, init);
      }

      const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), {
          headers: {
            'content-type': 'application/json'
          },
          status
        });

      if (url.pathname === '/api/v1/orders' && method === 'POST') {
        return json({
          currencyCode: 'MMK',
          id: 'order-1',
          note: '',
          orderNumber: 'ORD-1001',
          status: 'draft',
          storeId: '22222222-2222-2222-2222-222222222222',
          subtotalMinor: 0,
          taxTotalMinor: 0,
          totalMinor: 0
        });
      }

      if (url.pathname === '/api/v1/orders/order-1/lines' && method === 'PUT') {
        return json({
          currencyCode: 'MMK',
          id: 'order-1',
          note: '',
          orderNumber: 'ORD-1001',
          status: 'draft',
          storeId: '22222222-2222-2222-2222-222222222222',
          subtotalMinor: 420000,
          taxTotalMinor: 21000,
          totalMinor: 441000
        });
      }

      if (url.pathname === '/api/v1/orders/order-1/submit' && method === 'POST') {
        return json({
          id: 'order-1',
          orderNumber: 'ORD-1001'
        });
      }

      if (url.pathname === '/api/v1/payment-tokens' && method === 'POST') {
        return json(
          {
            id: 'token-1',
            provider: 'psp-sim',
            providerToken: 'sim_tok_pos_ui'
          },
          201
        );
      }

      if (url.pathname === '/api/v1/payments/authorizations' && method === 'POST') {
        return json(
          {
            id: 'payment-1',
            orderId: 'order-1',
            provider: 'psp-sim',
            providerPaymentId: 'provider-1',
            status: 'authorized'
          },
          201
        );
      }

      if (url.pathname === '/api/v1/orders/order-1/payments/authorize' && method === 'POST') {
        return json({
          id: 'order-1',
          orderNumber: 'ORD-1001'
        });
      }

      if (url.pathname === '/api/v1/payments/payment-1/capture' && method === 'POST') {
        return json({
          id: 'payment-1',
          orderId: 'order-1',
          provider: 'psp-sim',
          providerPaymentId: 'provider-1',
          status: 'captured'
        });
      }

      if (url.pathname === '/api/v1/orders/order-1/payments/capture' && method === 'POST') {
        return json({
          id: 'order-1',
          orderNumber: 'ORD-1001'
        });
      }

      return json({
        id: 'order-1',
        orderNumber: 'ORD-1001',
        provider: 'psp-sim',
        providerPaymentId: 'provider-1',
        status: 'captured'
      });
    };
  });

  await page.goto('/');
  await page.getByRole('button', { name: /Tamarind Spark/i }).click();
  await page.getByRole('button', { name: /Take payment/i }).click();

  await expect(page.getByText('Mode: live')).toBeVisible();
  await expect(page.getByText('Pending sync: 0')).toBeVisible();
  await expect(page.getByRole('button', { name: /ORD-1001 .*synced/i })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Thermal', exact: true })).toBeVisible();
});
