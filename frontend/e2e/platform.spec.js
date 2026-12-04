/** Exercise platform links and backend content through the real API. */
import { test, expect } from '@playwright/test';

test('browse workforce, graph and linked application', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const response = page.waitForResponse((item) => item.url().includes('/api/v1/platform/agents?'));
  await page.getByRole('link', { name: 'AI Agent Workforce' }).click();
  const agents = await (await response).json();
  expect(agents.total).toBe(8);
  await expect(page.getByText(agents.items[0].name)).toBeVisible();
  const graph = page.waitForResponse((item) => item.url().includes('/api/v1/platform/nodes?'));
  await page.getByRole('link', { name: 'Knowledge graph', exact: true }).click();
  const nodes = await (await graph).json();
  await expect(page.getByText(`Application: ${nodes.items[0].name}`)).toBeVisible();
  await page.getByRole('link', { name: 'Open application' }).first().click();
  await expect(page.getByRole('heading', { name: nodes.items[0].name })).toBeVisible();
  await page.getByRole('link', { name: 'Test Data Management' }).click();
  await expect(page.getByText('Claims Hub masked sample')).toBeVisible();
  expect(errors).toEqual([]);
});
