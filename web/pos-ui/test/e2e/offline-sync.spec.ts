import { expect, test } from '@playwright/test';

test('queues a sale while offline', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Simulate offline lane').check();
  await page.getByRole('button', { name: /Tamarind Spark/i }).click();
  await page.getByRole('button', { name: /Queue sale/i }).click();

  await expect(page.getByText('Offline-safe sale queued. It will retry when sync runs.')).toBeVisible();
  await expect(page.getByText('Pending sync: 1')).toBeVisible();
  await expect(page.getByRole('button', { name: /QUEUED-.*pending/i })).toBeVisible();
});
