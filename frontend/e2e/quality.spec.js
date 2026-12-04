/** Exercise quality navigation and persisted decisions through the real API. */
import { test, expect } from '@playwright/test';

test('navigate release, review, governance and sample outcomes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'HTH', exact: true }).click();
  const listing = page.waitForResponse((response) => response.url().includes('/api/v1/quality/releases?'));
  await page.getByRole('link', { name: 'Release Readiness', exact: true }).click();
  expect((await listing).status()).toBe(200);
  const detail = page.waitForResponse((response) => response.url().endsWith('/api/v1/quality/releases/REL-301'));
  await page.getByRole('link', { name: 'Claims 24.4' }).click();
  const record = await (await detail).json();
  expect(record.gates).toHaveLength(16);
  await expect(page.getByText(record.gates[13].name)).toBeVisible();
  await page.getByLabel('Decision reason').fill('Reviewed sample evidence');
  const review = page.waitForResponse((response) => response.url().endsWith('/REL-301/review') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save review' }).click();
  expect((await (await review).json()).reviewStatus).toBe('Approved');
  await page.reload();
  await expect(page.getByText('Reviewed sample evidence')).toBeVisible();
  await page.getByRole('link', { name: 'Governance & Compliance' }).click();
  await page.getByRole('link', { name: 'Claims release evidence review' }).click();
  await expect(page.getByText('Test results and review record')).toBeVisible();
  await page.getByRole('link', { name: 'Governance', exact: true }).click();
  await page.getByRole('link', { name: 'Post-deployment', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Post-deployment monitoring' })).toBeVisible();
  expect(errors).toEqual([]);
});
