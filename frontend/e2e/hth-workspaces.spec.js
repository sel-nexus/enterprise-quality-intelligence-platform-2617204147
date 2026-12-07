/** Exercise HTH navigation with the live demo API and browser-local favorites. */
import { test, expect } from '@playwright/test';

test('investigate an execution and revisit a favorited suite', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/hth/analytics');
  await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible();
  await page.getByRole('link', { name: 'Review triage' }).click();
  await page.getByLabel('Application scope').selectOption('APP-105');
  await expect(page.getByText('Access check failed')).toBeVisible();
  await page.getByRole('link', { name: 'EX-505' }).click();
  await expect(page.getByRole('heading', { name: 'Execution EX-505' })).toBeVisible();
  await expect(page.getByText('Access check failed')).toBeVisible();
  await page.getByRole('link', { name: 'Favorited Test Suites', exact: true }).click();
  await page.getByLabel('Application scope').selectOption('APP-101');
  const favorite = page.getByRole('button', { name: 'Add favorite: Claims regression suite' });
  await expect(favorite).toBeVisible();
  await favorite.click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Remove favorite: Claims regression suite' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('link', { name: 'Claims regression suite', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Claims regression suite' })).toBeVisible();
  await expect(page.getByText('Claims core journey')).toBeVisible();
  expect(errors).toEqual([]);
});

test('browse fictional defect and unit records returned by the backend', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'HTH', exact: true }).click();
  await page.getByRole('link', { name: 'Bugs/Defects', exact: true }).click();
  const defectResponse = page.waitForResponse((response) => response.url().includes('/api/v1/testing/defects?') && new URL(response.url()).searchParams.get('applicationId') === 'APP-101' && response.ok());
  await page.getByLabel('Application scope').selectOption('APP-101');
  const defects = await (await defectResponse).json();
  expect(defects.items.length).toBeGreaterThan(0);
  const defect = defects.items[0];
  await page.getByRole('link', { name: new RegExp(defect.id) }).click();
  await expect(page.getByText(`Severity: ${defect.severity}`, { exact: false })).toBeVisible();
  await expect(page.getByRole('link', { name: `Release ${defect.releaseId}` })).toHaveAttribute('href', `/releases/${defect.releaseId}`);
  await page.getByRole('link', { name: 'Unit Tests', exact: true }).click();
  const unitResponse = page.waitForResponse((response) => response.url().includes('/api/v1/testing/unit-results?') && new URL(response.url()).searchParams.get('applicationId') === 'APP-101' && response.ok());
  await page.getByLabel('Application scope').selectOption('APP-101');
  const units = await (await unitResponse).json();
  expect(units.items.length).toBeGreaterThan(0);
  const unit = units.items[0];
  await page.getByRole('link', { name: new RegExp(unit.id) }).click();
  await expect(page.getByText(unit.details, { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: `Execution ${unit.executionId}` })).toHaveAttribute('href', `/executions/${unit.executionId}`);
  await page.getByLabel('Search records').fill('no matching fictional record');
  await expect(page.getByText(/No records match these filters/)).toBeVisible();
  expect(errors).toEqual([]);
});
