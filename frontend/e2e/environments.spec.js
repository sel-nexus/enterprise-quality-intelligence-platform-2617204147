/** Exercise the environment journey against the real backend and MongoDB. */
import { test, expect } from '@playwright/test';

test('navigate between a linked environment, its application and release', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const inventory = page.waitForResponse((response) => response.url().includes('/api/v1/environments?') && response.request().method() === 'GET');
  await page.goto('/environments');
  const response = await inventory;
  expect(response.status()).toBe(200);
  const environment = (await response.json()).items.find((item) => item.linkedApplication && item.linkedRelease);
  expect(environment).toBeDefined();
  await page.getByLabel('Environment', { exact: true }).selectOption(environment.id);
  await page.getByRole('link', { name: environment.linkedApplication.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/applications/${environment.linkedApplication.id}$`));
  await expect(page.getByRole('heading', { name: environment.linkedApplication.name })).toBeVisible();
  await page.getByRole('link', { name: 'View linked environments' }).click();
  await expect(page).toHaveURL(new RegExp(`applicationId=${environment.linkedApplication.id}`));
  await page.getByLabel('Environment', { exact: true }).selectOption(environment.id);
  await page.getByRole('link', { name: environment.linkedRelease.name, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/releases/${environment.linkedRelease.id}$`));
  await expect(page.getByText(environment.linkedRelease.name).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('read-only persona can browse but cannot reserve or save an assessment', async ({ page }) => {
  const errors = [];
  const mutations = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/v1\/environments\//.test(request.url())) mutations.push(request.url());
  });
  await page.goto('/environments');
  await expect(page.getByRole('heading', { name: 'Reserve environment' })).toBeVisible();
  await page.getByLabel('Purpose').fill('Browser regression');
  await page.getByLabel('Start').fill('2030-01-01T10:00');
  await page.getByLabel('End').fill('2030-01-01T11:00');
  await page.getByLabel('Assessment note').fill('Browser read-only check');
  await page.getByLabel('Demo persona').selectOption('Read Only User');
  await expect(page).toHaveURL(/\/overview\/read-only$/);
  await page.getByRole('button', { name: 'Application Master' }).click();
  await page.getByRole('link', { name: 'Environments', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Environment inventory' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reserve' })).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save assessment' })).toBeDisabled();
  await page.getByLabel('Purpose').fill('Browser regression');
  await page.getByLabel('Start').fill('2030-01-01T10:00');
  await page.getByLabel('End').fill('2030-01-01T11:00');
  await page.getByLabel('Assessment note').fill('Browser read-only check');
  await page.getByRole('button', { name: 'Reserve' }).evaluate((button) => button.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  await page.getByRole('button', { name: 'Save assessment' }).evaluate((button) => button.form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })));
  expect(mutations).toEqual([]);
  expect(errors).toEqual([]);
});

test('invalid reservation times show an error without persisting a reservation', async ({ page }) => {
  const errors = [];
  const mutations = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('request', (request) => {
    if (request.method() === 'POST' && /\/api\/v1\/environments\//.test(request.url())) mutations.push(request.url());
  });

  const inventory = page.waitForResponse((response) => response.url().includes('/api/v1/environments?') && response.request().method() === 'GET');
  await page.goto('/environments');
  const initialResponse = await inventory;
  expect(initialResponse.status()).toBe(200);
  const initialData = await initialResponse.json();
  expect(initialData.items.length).toBeGreaterThan(0);
  const environment = initialData.items[0];
  await page.getByLabel('Environment', { exact: true }).selectOption(environment.id);
  await expect(page.getByRole('link', { name: environment.application, exact: true })).toBeVisible();
  for (const end of ['2030-01-01T10:00', '2030-01-01T09:00']) {
    await page.getByLabel('Purpose').fill('Invalid reservation browser check');
    await page.getByLabel('Start').fill('2030-01-01T10:00');
    await page.getByLabel('End').fill(end);
    await expect(page.getByRole('button', { name: 'Reserve' })).toBeEnabled();
    await page.getByRole('button', { name: 'Reserve' }).click();
    await expect(page.getByRole('alert')).toHaveText('Reservation end must be after start.');
    await expect(page.getByRole('alert')).toBeVisible();

    const reloadedInventory = page.waitForResponse((response) => response.url().includes('/api/v1/environments?') && response.request().method() === 'GET');
    await page.reload();
    const reloadedResponse = await reloadedInventory;
    expect(reloadedResponse.status()).toBe(200);
    const reloadedData = await reloadedResponse.json();
    const reloadedEnvironment = reloadedData.items.find((item) => item.id === environment.id);
    expect(reloadedEnvironment).toBeDefined();
    expect(reloadedEnvironment.reservations).toEqual(environment.reservations);
    await page.getByLabel('Environment', { exact: true }).selectOption(environment.id);
    await expect(page.getByRole('alert')).toHaveCount(0);
  }
  expect(mutations).toEqual([]);
  expect(errors).toEqual([]);
});

test('reservation persists after reload and an overlapping reservation is rejected', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push({ text: error.message, url: '' }));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push({ text: message.text(), url: message.location().url });
  });

  const inventory = page.waitForResponse((response) => response.url().includes('/api/v1/environments?') && response.request().method() === 'GET');
  await page.goto('/environments');
  const initialResponse = await inventory;
  expect(initialResponse.status()).toBe(200);
  const initialData = await initialResponse.json();
  const environment = initialData.items.find((item) => item.availability === 'Available' && item.readiness === 'Ready' && item.reservations.length < 99);
  expect(environment).toBeDefined();
  await page.getByLabel('Environment', { exact: true }).selectOption(environment.id);

  // Choose a distinct far-future hour not already occupied on this environment.
  let start;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = Date.UTC(2200, 0, 1) + Math.floor(Math.random() * 80 * 365 * 24) * 60 * 60 * 1000;
    if (environment.reservations.every((item) => candidate + 60 * 60 * 1000 <= Date.parse(item.start) || candidate >= Date.parse(item.end))) {
      start = candidate;
      break;
    }
  }
  expect(start).toBeDefined();
  const end = start + 60 * 60 * 1000;
  const [startInput, endInput, overlapStartInput, overlapEndInput] = await page.evaluate((times) => times.map((time) => {
    const date = new Date(time);
    const pad = (value) => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }), [start, end, start + 30 * 60 * 1000, end + 30 * 60 * 1000]);
  const purpose = `Reservation browser check ${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const actor = 'Reservation browser tester';
  await page.getByLabel('Self-declared demo actor').fill(actor);
  await page.getByLabel('Purpose').fill(purpose);
  await page.getByLabel('Start').fill(startInput);
  await page.getByLabel('End').fill(endInput);
  const reservationPath = `/api/v1/environments/${encodeURIComponent(environment.id)}/reservations`;
  const saved = page.waitForResponse((response) => response.url().endsWith(reservationPath) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Reserve', exact: true }).click();
  const savedResponse = await saved;
  expect(savedResponse.status()).toBe(201);
  expect(savedResponse.request().postDataJSON()).toEqual({ actor, purpose, start: new Date(start).toISOString(), end: new Date(end).toISOString() });
  const savedEnvironment = await savedResponse.json();
  expect(savedEnvironment.id).toBe(environment.id);
  const reservation = savedEnvironment.reservations.find((item) => item.purpose === purpose);
  expect(reservation).toMatchObject({ actor, purpose, identity: 'Self-declared demo identity' });
  expect(reservation.id).toMatch(/^RESV-/);
  expect(Date.parse(reservation.start)).toBe(start);
  expect(Date.parse(reservation.end)).toBe(end);
  await expect(page.getByText('Reservation recorded with a self-declared demo identity.')).toBeVisible();
  await expect(page.getByText(purpose, { exact: false })).toBeVisible();

  const reloadInventory = page.waitForResponse((response) => response.url().includes('/api/v1/environments?') && response.request().method() === 'GET');
  await page.reload();
  const reloadResponse = await reloadInventory;
  expect(reloadResponse.status()).toBe(200);
  const reloadedEnvironment = (await reloadResponse.json()).items.find((item) => item.id === environment.id);
  expect(reloadedEnvironment.reservations).toEqual(savedEnvironment.reservations);
  await page.getByLabel('Environment', { exact: true }).selectOption(environment.id);
  await expect(page.getByText(purpose, { exact: false })).toBeVisible();

  const overlapPurpose = `${purpose} overlap`;
  await page.getByLabel('Self-declared demo actor').fill(actor);
  await page.getByLabel('Purpose').fill(overlapPurpose);
  await page.getByLabel('Start').fill(overlapStartInput);
  await page.getByLabel('End').fill(overlapEndInput);
  const conflict = page.waitForResponse((response) => response.url().endsWith(reservationPath) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Reserve', exact: true }).click();
  const conflictResponse = await conflict;
  expect(conflictResponse.status()).toBe(409);
  expect(conflictResponse.request().postDataJSON()).toEqual({ actor, purpose: overlapPurpose, start: new Date(start + 30 * 60 * 1000).toISOString(), end: new Date(end + 30 * 60 * 1000).toISOString() });
  const conflictBody = await conflictResponse.json();
  expect(conflictBody.detail).toBe('Reservation conflicts, environment is not ready, or reservation limit reached');
  await expect(page.getByRole('alert')).toHaveText(conflictBody.detail);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByText(purpose, { exact: false })).toBeVisible();

  const afterConflict = page.waitForResponse((response) => response.url().includes('/api/v1/environments?') && response.request().method() === 'GET');
  await page.reload();
  const afterConflictResponse = await afterConflict;
  expect(afterConflictResponse.status()).toBe(200);
  const finalEnvironment = (await afterConflictResponse.json()).items.find((item) => item.id === environment.id);
  expect(finalEnvironment.reservations).toEqual(savedEnvironment.reservations);
  expect(finalEnvironment.reservations.find((item) => item.id === reservation.id)).toEqual(reservation);
  expect(finalEnvironment.reservations.some((item) => item.purpose === overlapPurpose)).toBe(false);
  await page.getByLabel('Environment', { exact: true }).selectOption(environment.id);
  await expect(page.getByText(purpose, { exact: false })).toBeVisible();
  // Chromium can log the expected failed HTTP resource; do not suppress other errors.
  const unexpectedErrors = errors.filter((error) => !(error.url.endsWith(reservationPath) && /^Failed to load resource: the server responded with a status of 409 \(Conflict\)$/.test(error.text)));
  expect(unexpectedErrors).toEqual([]);
});

test('browse linked inventory and persist a demo readiness assessment', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'Application Master' }).click();
  const pending = page.waitForResponse((response) => response.url().includes('/api/v1/environments?'));
  await page.getByRole('link', { name: 'Environments', exact: true }).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  const data = await response.json();
  expect(data.total).toBeGreaterThan(0);
  const environment = data.items[0];
  await expect(page.getByRole('link', { name: environment.application, exact: true })).toBeVisible();
  await page.getByLabel('Assessment note').fill('Browser sample assessment');
  const saved = page.waitForResponse((res) => res.url().endsWith(`/api/v1/environments/${environment.id}/readiness`) && res.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save assessment' }).click();
  expect((await saved).status()).toBe(200);
  await expect(page.getByText('Manual readiness assessment recorded.')).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Browser sample assessment/)).toBeVisible();
  expect(errors).toEqual([]);
});
