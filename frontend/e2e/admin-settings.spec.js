/** Exercise persisted simulated configuration through real API responses. */
import { test, expect } from '@playwright/test';

test('administrator changes a demo flag and sees persisted audit history', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.addInitScript(() => localStorage.setItem('eqip.workspace.v1', JSON.stringify({ persona: 'Platform Administrator' })));
  const catalogResponse = page.waitForResponse((response) => response.url().includes('/api/v1/platform/admin/settings') && response.request().method() === 'GET');
  await page.goto('/administration');
  const catalog = await (await catalogResponse).json();
  const setting = catalog.items.find((item) => item.id === 'feature-flag');
  expect(setting).toBeTruthy();
  await page.getByText(/Feature Flag Management · Quality insights preview/).click();
  const input = page.getByLabel('Value for Quality insights preview');
  await expect(input).toHaveValue(setting.value);
  const nextValue = `Demo preview ${Date.now()}`;
  await input.fill(nextValue);
  const savedResponse = page.waitForResponse((response) => response.url().includes('/api/v1/platform/admin/settings/feature-flag') && response.request().method() === 'PATCH');
  await page.getByRole('button', { name: 'Save setting Quality insights preview' }).click();
  expect((await savedResponse).ok()).toBeTruthy();
  await expect(page.getByText(new RegExp(`→ ${nextValue}`))).toBeVisible();
  await page.reload();
  await page.getByText(/Feature Flag Management · Quality insights preview/).click();
  await expect(input).toHaveValue(nextValue);
  await expect(page.getByText(/not authentication or authorization/)).toBeVisible();
  await expect(page.getByText(/Database: reachable/)).toBeVisible();
  expect(errors).toEqual([]);
});
