/** Verify the real browser journey without external integrations. */
import { test, expect } from '@playwright/test';

test('overview filters, permission demo, persistence and browser navigation', async ({ page }) => {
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
  await page.goto('/unknown');
  await expect(page.getByRole('heading', { name: 'Workspace unavailable' })).toBeVisible();
  await page.getByRole('link', { name: 'Return to overview' }).click();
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

test('mobile navigation exposes upcoming sections without fake links', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('button', { name: 'Application Master' }).click();
  await expect(page.getByRole('complementary', { name: 'Workspace navigation' }).getByText('Applications', { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Applications', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close navigation' }).click();
  await expect(page.getByRole('heading', { name: 'Quality at a glance' })).toBeVisible();
});
