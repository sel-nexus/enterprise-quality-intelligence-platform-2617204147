/** Exercise catalog navigation against live fictional inventory responses. */
import { test, expect } from '@playwright/test';

test('browse seeded catalog references and drill into linked applications', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Application Master' }).click();
  for (const [title, kind] of [['APIs & Services', 'apis'], ['Dependencies', 'dependencies'], ['Ownership & Contacts', 'ownership']]) {
    const pending = page.waitForResponse((response) => response.url().includes(`/api/v1/application-master/${kind}?`) && response.request().method() === 'GET');
    await page.getByRole('link', { name: title, exact: true }).click();
    const response = await pending;
    expect(response.status()).toBe(200);
    const data = await response.json();
    expect(data.items.length).toBeGreaterThan(0);
    const item = data.items[0];
    const row = page.getByRole('row').filter({ hasText: item.id });
    await expect(row).toContainText(item.name);
    await expect(row).toContainText(item.application);
    if (kind === 'ownership') await expect(row).toContainText(item.email);
    if (kind === 'dependencies') {
      await expect(row).toContainText(item.targetApplication);
      await expect(row.getByRole('link', { name: item.targetApplication })).toHaveAttribute('href', `/applications/${item.targetApplicationId}`);
    }
    const filtered = page.waitForResponse((result) => result.url().includes(`/api/v1/application-master/${kind}?`) && result.url().includes(`search=${item.id}`));
    await page.getByLabel('Search catalog records').fill(item.id);
    expect((await (await filtered).json()).items[0].id).toBe(item.id);
    await expect(row).toBeVisible();
  }
  const first = page.getByRole('row').filter({ hasText: 'CONTACT-' }).first();
  const appLink = first.getByRole('link').first();
  const appName = await appLink.textContent();
  const appId = (await appLink.getAttribute('href')).split('/').pop();
  await appLink.click();
  await expect(page.getByRole('heading', { name: appName, exact: true })).toBeVisible();
  const selected = page.waitForResponse((response) => response.url().includes('/api/v1/application-master/ownership?') && new URL(response.url()).searchParams.get('applicationId') === appId);
  await page.locator('main').getByRole('link', { name: 'Ownership & Contacts' }).click();
  const selectedResponse = await selected;
  expect(selectedResponse.status()).toBe(200);
  const body = await selectedResponse.json();
  expect(body.items.length).toBeGreaterThan(0);
  const contact = page.getByRole('row').filter({ hasText: body.items[0].id });
  await expect(contact).toBeVisible();
  await expect(contact).toContainText(body.items[0].name);
  expect(errors).toEqual([]);
});
