/** Exercise saved views and the user repository against the running backend. */
import { test, expect } from '@playwright/test';

test('save and restore a demand search, then remove it', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const response = page.waitForResponse((item) => item.url().includes('/api/v1/demand?'));
  await page.goto('/demand/pipeline');
  expect((await response).ok()).toBeTruthy();
  await page.getByLabel('Search demand or application').fill('Claims');
  await page.getByLabel('Saved view name').fill('Claims view');
  await page.getByRole('button', { name: 'Save current demand view' }).click();
  await page.getByRole('link', { name: 'Bookmarks', exact: true }).click();
  await page.getByRole('link', { name: 'Claims view', exact: true }).click();
  await expect(page.getByLabel('Search demand or application')).toHaveValue('Claims');
  await page.getByRole('link', { name: 'Bookmarks', exact: true }).click();
  await page.getByRole('button', { name: 'Remove view: Claims view' }).click();
  await expect(page.getByText('No saved demand views. Open a demand workspace to save one.')).toBeVisible();
  expect(errors).toEqual([]);
});

test('user repository displays backend records and restricts controls in the UI', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const response = page.waitForResponse((item) => item.url().includes('/api/v1/platform/users?'));
  await page.goto('/administration');
  const result = await (await response).json();
  const record = result.items.find((item) => item.id === 'USER-02');
  expect(record).toBeTruthy();
  await page.getByLabel('Search users').fill(record.id);
  await page.getByText(new RegExp(`${record.name} · ${record.id}`)).click();
  await expect(page.getByText(record.email, { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: `Save ${record.id}` })).toBeDisabled();
  await expect(page.getByText(/not authentication or authorization/)).toBeVisible();
  expect(errors).toEqual([]);
});
