import { expect, test } from '@playwright/test';

test('switches receipt preview templates after a queued sale', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Simulate offline lane').check();
  await page.getByRole('button', { name: /Tamarind Spark/i }).click();
  await page.getByRole('button', { name: /Queue sale/i }).click();
  await page.getByRole('button', { name: 'Full' }).click();

  await expect(page.getByText('Grand Total')).toBeVisible();
  await expect(page.getByText('Sync: PENDING')).toBeVisible();
});
