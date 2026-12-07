/** Verify the real browser journey without external integrations. */
import { test, expect } from '@playwright/test';

test('overview filters, permission demo and persistence', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Quality at a glance' })).toBeVisible();
  await expect(page.getByText('Maya Patel')).toBeVisible();
  await page.getByRole('button', { name: 'Save action' }).first().click();
  await page.getByLabel('Demo persona').selectOption('Read Only User');
  await expect(page).toHaveURL(/\/overview\/read-only$/);
  await expect(page.getByRole('button', { name: 'Remove saved action' })).toBeDisabled();
  await page.getByLabel('Segment', { exact: true }).selectOption('Growth');
  await expect(page.getByText('Avery Brooks')).toBeVisible();
  await expect(page.getByText('Maya Patel')).not.toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Demo persona')).toHaveValue('Read Only User');
  await expect(page.getByLabel('Segment', { exact: true })).toHaveValue('Growth');
  expect(errors).toEqual([]);
});

test('unknown route supports returning to overview and browser back', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/unknown');
  await expect(page.getByRole('heading', { name: 'Workspace unavailable' })).toBeVisible();
  await page.getByRole('link', { name: 'Return to overview' }).click();
  await expect(page.getByRole('heading', { name: 'Quality at a glance' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Workspace unavailable' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('linked segment examples filter and drill into sample details', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await expect(page.getByText('Change Failure Rate')).toBeVisible();
  await page.getByLabel('Application', { exact: true }).selectOption('Member Enrollment');
  await expect(page.getByText('Avery Brooks')).toBeVisible();
  await expect(page.getByText('Maya Patel')).toHaveCount(0);
  await page.getByRole('button', { name: 'View Growth segment details' }).click();
  const detail = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Growth segment details' }) });
  await expect(detail.getByText('Enrollment smoke suite')).toBeVisible();
  await expect(detail.getByText('Approval outstanding')).toBeVisible();
  await expect(detail.getByText(/78 → 76 → 73/)).toBeVisible();
  await page.getByLabel('Environment', { exact: true }).selectOption('QA');
  await expect(page.getByText(/No segments match/)).toBeVisible();
  expect(errors).toEqual([]);
});

test('mobile navigation exposes the application inventory', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Application Master' }).click();
  await expect(page.getByRole('complementary', { name: 'Workspace navigation' }).getByText('Applications', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Applications', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Close navigation' }).click();
  await expect(page.getByRole('heading', { name: 'Quality at a glance' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('inventory refresh shows loading until the live backend responds', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const initial = page.waitForResponse((response) => response.url().endsWith('/api/v1/overview'));
  await page.goto('/');
  expect((await initial).status()).toBe(200);
  await expect(page.getByText('Stored applications')).toBeVisible();

  let releaseRequest;
  let requestReached;
  const held = new Promise((resolve) => { releaseRequest = resolve; });
  const reached = new Promise((resolve) => { requestReached = resolve; });
  await page.route('**/api/v1/overview', async (route) => {
    requestReached();
    await held;
    await route.continue();
  });
  const refreshed = page.waitForResponse((response) => response.url().endsWith('/api/v1/overview'));
  try {
    await page.getByRole('button', { name: 'Refresh data' }).click();
    await reached;
    await expect(page.getByRole('status').filter({ hasText: 'Loading inventory count' })).toBeVisible();
  } finally {
    releaseRequest();
  }
  const response = await refreshed;
  expect(response.status()).toBe(200);
  const inventory = await response.json();
  await expect(page.getByRole('status').filter({ hasText: 'Loading inventory count' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Database inventory indicator' })).toContainText(String(inventory.total_applications));
  expect(errors).toEqual([]);
});
