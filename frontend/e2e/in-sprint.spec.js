/** Exercise the in-sprint dashboard through the live API and seeded MongoDB. */
import { test, expect } from '@playwright/test';

test('filters snapshots, switches metrics, pages squads and retains the scope', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const firstResponse = page.waitForResponse((response) => response.url().includes('/api/v1/testing/in-sprint?') && response.request().method() === 'GET');
  await page.goto('/hth/in-sprint');
  const first = await firstResponse;
  expect(first.status()).toBe(200);
  const initial = await first.json();
  expect(initial.defects.totals.squads).toBeGreaterThan(5);
  await expect(page.getByText(`Squads 1–5 of ${initial.defects.totals.squads}`)).toBeVisible();
  const nextResponse = page.waitForResponse((response) => response.url().includes('offset=5') && response.url().includes('/in-sprint?'));
  await page.getByRole('button', { name: 'Next squads' }).click();
  const second = await (await nextResponse).json();
  await expect(page.getByRole('row').filter({ hasText: second.defects.items[0].squad })).toBeVisible();
  await page.getByLabel('Portfolio', { exact: true }).selectOption('Insurance');
  await page.getByLabel('Project', { exact: true }).selectOption('Claims Hub');
  await page.getByLabel('Squad', { exact: true }).selectOption('Claims quality');
  const filteredResponse = page.waitForResponse((response) => response.url().includes('sprint=Sprint+24') && response.url().includes('/in-sprint?'));
  await page.getByLabel('Sprint', { exact: true }).selectOption('Sprint 24');
  const filtered = await (await filteredResponse).json();
  await expect(page.getByText('Unique linked tests:')).toContainText(String(Object.values(filtered.testCategories).reduce((a, b) => a + b, 0)));
  await expect(page.getByRole('row').filter({ hasText: 'Claims quality' })).toContainText(String(filtered.defects.items[0].total));
  await page.getByRole('button', { name: 'Jira Tickets', exact: true }).click();
  await expect(page.getByText('linked ticket references')).toContainText(String(filtered.storyMetrics.tickets));
  await page.getByRole('button', { name: 'Automation', exact: true }).click();
  await expect(page.getByText(/In-sprint automation:/)).toContainText(String(filtered.testCategories.Automated));
  await page.getByRole('button', { name: 'Jira Trends' }).click();
  expect(filtered.trends).toHaveLength(6);
  const last = filtered.trends.at(-1);
  await expect(page.getByRole('row').filter({ hasText: last.pi })).toContainText(String(last.automationBacklog));
  await page.reload();
  await expect(page.getByLabel('Squad', { exact: true })).toHaveValue('Claims quality');
  await expect(page.getByRole('row').filter({ hasText: last.pi })).toBeVisible();
  expect(errors).toEqual([]);
});
