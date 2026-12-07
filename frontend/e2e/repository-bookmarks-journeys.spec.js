/** Cover the simulated user repository and locally saved suite bookmarks. */
import { test, expect } from '@playwright/test';

test('administrator filters and updates a user record, then sees it after navigation', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  const initialUsers = page.waitForResponse((response) => response.url().includes('/api/v1/platform/users?'));
  await page.getByRole('link', { name: 'Administration', exact: true }).click();
  const usersResult = await initialUsers;
  expect(usersResult.ok()).toBeTruthy();
  const user = (await usersResult.json()).items.find((item) => item.id === 'USER-02');
  expect(user).toBeTruthy();
  await page.getByLabel('Search users').fill(user.id);
  const detail = page.locator('details').filter({ hasText: user.id });
  await detail.locator('summary').click();
  await expect(detail).toContainText(user.email);
  await expect(detail.getByRole('button', { name: `Save ${user.id}` })).toBeDisabled();
  await expect(page.getByText(/not authentication or authorization/)).toBeVisible();
  await page.getByLabel('Search users').fill('no-such-user-987654');
  await expect(page.getByText('No users match these filters.')).toBeVisible();

  const switchProfile = page.waitForResponse((response) => response.url().includes('/api/v1/profiles/Platform%20Administrator') && response.request().method() === 'GET');
  await page.getByLabel('Demo persona').selectOption('Platform Administrator');
  expect((await switchProfile).ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/overview\/platform$/);
  const adminUsers = page.waitForResponse((response) => response.url().includes('/api/v1/platform/users?'));
  await page.getByRole('link', { name: 'Administration', exact: true }).click();
  expect((await adminUsers).ok()).toBeTruthy();
  await page.getByLabel('Search users').fill(user.id);
  const adminDetail = page.locator('details').filter({ hasText: user.id });
  await adminDetail.locator('summary').click();
  const nextStatus = user.status === 'Active' ? 'Inactive' : 'Active';
  try {
  await adminDetail.getByLabel(`Status for ${user.id}`).selectOption(nextStatus);
  const update = page.waitForResponse((response) => response.url().endsWith(`/api/v1/platform/users/${user.id}`) && response.request().method() === 'PATCH');
  await adminDetail.getByRole('button', { name: `Save ${user.id}` }).click();
  const updateResult = await update;
  expect(updateResult.ok()).toBeTruthy();
  const saved = await updateResult.json();
  expect(saved).toMatchObject({ id: user.id, status: nextStatus });
  await expect(page.getByText(`${user.id} updated in the demo repository.`)).toBeVisible();
  await page.getByRole('link', { name: 'Bookmarks', exact: true }).click();
  const revisit = page.waitForResponse((response) => response.url().includes('/api/v1/platform/users?'));
  await page.getByRole('link', { name: 'Administration', exact: true }).click();
  const revisitResult = await revisit;
  expect(revisitResult.ok()).toBeTruthy();
  expect((await revisitResult.json()).items.find((item) => item.id === user.id).status).toBe(nextStatus);
  await page.getByLabel('Search users').fill(user.id);
  await expect(page.locator('details').filter({ hasText: user.id }).locator('summary')).toContainText(nextStatus);
  } finally {
    const restored = await page.request.patch(`/api/v1/platform/users/${user.id}`, { data: { role: user.role, status: user.status } });
    expect(restored.ok()).toBeTruthy();
  }
  expect(errors).toEqual([]);
});

test('favorite a backend suite, revisit it from bookmarks, and remove it', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'HTH', exact: true }).click();
  await page.getByRole('link', { name: 'Favorited Test Suites', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Favorited Test Suites' })).toBeVisible();
  const suitesResponse = page.waitForResponse((response) => response.url().includes('/api/v1/testing/test-suites?') && new URL(response.url()).searchParams.get('applicationId') === 'APP-101');
  await page.getByLabel('Application scope').selectOption('APP-101');
  const suiteResult = await suitesResponse;
  expect(suiteResult.ok()).toBeTruthy();
  const suite = (await suiteResult.json()).items.find((item) => item.id === 'SUITE-201');
  expect(suite).toBeTruthy();
  await page.getByRole('button', { name: `Add favorite: ${suite.name}` }).click();
  const detailResponse = page.waitForResponse((response) => response.url().endsWith(`/api/v1/testing/test-suites/${suite.id}`));
  await page.getByRole('link', { name: 'Bookmarks', exact: true }).click();
  const detail = await detailResponse;
  expect(detail.ok()).toBeTruthy();
  expect(await detail.json()).toMatchObject({ id: suite.id, name: suite.name });
  const savedLink = page.getByRole('link', { name: `${suite.name} · ${suite.id}`, exact: true });
  await expect(savedLink).toBeVisible();
  await savedLink.click();
  await expect(page.getByRole('heading', { name: suite.name })).toBeVisible();
  await page.getByRole('link', { name: 'Bookmarks', exact: true }).click();
  await page.getByRole('button', { name: `Remove suite: ${suite.id}` }).click();
  await expect(page.getByText('No favorite suites.')).toBeVisible();
  expect(errors).toEqual([]);
});
