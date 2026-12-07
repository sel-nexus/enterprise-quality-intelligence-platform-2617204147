/** Traverse report domains and exercise their real, server-filtered results. */
import { test, expect } from '@playwright/test';

test('every catalog domain renders a backend record and supports a filtered empty result', async ({ page }) => {
  test.setTimeout(90000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const catalogResponse = page.waitForResponse((response) => response.url().endsWith('/api/v1/reports/catalog'));
  await page.getByRole('link', { name: 'Adoption & Reporting' }).click();
  const catalogResult = await catalogResponse;
  expect(catalogResult.ok()).toBeTruthy();
  const catalog = await catalogResult.json();
  const required = ['segment', 'executive', 'application', 'release', 'test-repository', 'execution', 'automation', 'defect', 'governance', 'post-deployment', 'adoption', 'ai-impact', 'demand', 'capacity'];
  expect(catalog.map((item) => item.key)).toEqual(expect.arrayContaining(required));
  const nav = page.getByRole('navigation', { name: 'Report domains' });
  for (const key of required) {
    const definition = catalog.find((item) => item.key === key);
    const responsePromise = page.waitForResponse((response) => response.url().includes(`/api/v1/reports/view/${key}?`) && response.request().method() === 'GET');
    await nav.getByRole('link', { name: definition.name, exact: true }).click();
    const response = await responsePromise;
    expect(response.ok(), key).toBeTruthy();
    const report = await response.json();
    expect(report.items.length, key).toBeGreaterThan(0);
    await expect(nav.getByRole('link', { name: definition.name, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('cell', { name: report.items[0].id, exact: true })).toBeVisible();
  }

  const repositoryResponse = page.waitForResponse((response) => response.url().includes('/api/v1/reports/view/test-repository?'));
  await nav.getByRole('link', { name: 'Test Repository', exact: true }).click();
  expect((await repositoryResponse).ok()).toBeTruthy();
  const manualResponse = page.waitForResponse((response) => response.url().includes('/api/v1/reports/view/test-repository?') && new URL(response.url()).searchParams.get('automation') === 'Manual');
  await page.locator('main form').getByLabel('Automation').selectOption('Manual');
  const manualResult = await manualResponse;
  expect(manualResult.ok()).toBeTruthy();
  const manual = await manualResult.json();
  expect(manual.items.length).toBeGreaterThan(0);
  expect(manual.items.every((item) => item.automation === 'Manual')).toBe(true);
  await expect(page.getByRole('cell', { name: manual.items[0].id, exact: true })).toBeVisible();

  const emptyResponse = page.waitForResponse((response) => response.url().includes('/api/v1/reports/view/test-repository?') && new URL(response.url()).searchParams.get('applicationId') === 'APP-999999999');
  await page.locator('main form').getByLabel('Application ID').fill('APP-999999999');
  const emptyResult = await emptyResponse;
  expect(emptyResult.ok()).toBeTruthy();
  const empty = await emptyResult.json();
  expect(empty.items).toEqual([]);
  expect(empty.total).toBe(0);
  await expect(page.getByText('No matching records on this page.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();
  expect(errors).toEqual([]);
});
