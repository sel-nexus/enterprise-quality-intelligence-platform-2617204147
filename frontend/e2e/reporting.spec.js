/** Verify a report journey against actual backend responses. */
import { test, expect } from '@playwright/test';

test('navigate reports, filter records, customize columns and simulate export', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const initial = page.waitForResponse((response) => response.url().includes('/api/v1/reports/view/executive?'));
  await page.getByRole('link', { name: 'Adoption & Reporting' }).click();
  const first = await initial;
  expect(first.status()).toBe(200);
  const data = await first.json();
  expect(data.items.length).toBeGreaterThan(0);
  await expect(page.getByRole('cell', { name: data.items[0].name, exact: true })).toBeVisible();
  const filteredResponse = page.waitForResponse((response) => response.url().includes('/api/v1/reports/view/executive?') && response.url().includes('segment=Insurance'));
  await page.locator('main').getByRole('combobox', { name: 'Segment', exact: true }).selectOption('Insurance');
  const filtered = await (await filteredResponse).json();
  expect(filtered.items.length).toBeGreaterThan(0);
  expect(filtered.items.every((item) => item.segment === 'Insurance')).toBe(true);
  await expect(page.getByRole('cell', { name: filtered.items[0].name, exact: true })).toBeVisible();
  await page.getByRole('checkbox', { name: 'Application ID' }).uncheck();
  await expect(page.getByRole('columnheader', { name: 'Application ID' })).toHaveCount(0);
  await page.getByLabel('Export format').selectOption('PDF');
  await page.getByRole('button', { name: 'Simulate export' }).click();
  await expect(page.getByText(`Simulation: would export ${filtered.items.length} rows from this page as PDF. No file or external connection was created.`)).toBeVisible();
  const releaseResponse = page.waitForResponse((response) => response.url().includes('/api/v1/reports/view/release?'));
  await page.getByRole('navigation', { name: 'Report domains' }).getByRole('link', { name: 'Release', exact: true }).click();
  const releases = await (await releaseResponse).json();
  expect(releases.items.length).toBeGreaterThan(0);
  await expect(page.getByRole('cell', { name: releases.items[0].name, exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
