/** Exercise persona preferences through the live API and MongoDB. */
import { test, expect } from '@playwright/test';

test('profile preferences persist and remain separate for demo personas', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const responsePromise = page.waitForResponse((response) => response.url().includes('/api/v1/profiles/') && response.request().method() === 'GET');
  await page.getByRole('link', { name: 'My Profile', exact: true }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  const initial = await response.json();
  await expect(page.getByText(initial.email)).toBeVisible();
  const original = initial.preferences;
  try {
    await page.getByLabel('Saved filters').fill('Browser profile filter');
    const saved = page.waitForResponse((res) => res.url().includes('/api/v1/profiles/') && res.url().endsWith('/preferences') && res.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Save preferences' }).click();
    const result = await saved;
    expect(result.status()).toBe(200);
    expect((await result.json()).preferences.savedFilters).toEqual(['Browser profile filter']);
    await page.reload();
    await expect(page.getByLabel('Saved filters')).toHaveValue('Browser profile filter');
    const switchResponse = page.waitForResponse((res) => res.url().includes('/api/v1/profiles/Quality%20Engineer') && res.request().method() === 'GET');
    await page.getByLabel('Demo persona').selectOption('Quality Engineer');
    expect((await switchResponse).status()).toBe(200);
    await expect(page).not.toHaveURL(/\/profile$/);
    await page.getByRole('link', { name: 'My Profile', exact: true }).click();
    await expect(page.locator('main').getByText('Quality Engineer', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Saved filters')).not.toHaveValue('Browser profile filter');
  } finally {
    const restored = await page.request.put(`/api/v1/profiles/${encodeURIComponent(initial.id)}/preferences`, { data: original });
    expect(restored.status()).toBe(200);
  }
  expect(errors).toEqual([]);
});
