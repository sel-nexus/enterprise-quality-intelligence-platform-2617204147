/** Exercise quality navigation and persisted decisions through the real API. */
import { test, expect } from '@playwright/test';

test('newly linked suite appears on the release reached from its detail', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const name = `Release journey ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  await page.goto('/hth/tests?applicationId=APP-101');
  await expect(page.getByLabel('Suite application')).toHaveValue('APP-101');
  await expect(page.getByLabel('Suite linked release').locator('option[value="REL-301"]')).toBeAttached();
  await page.getByLabel('Suite name').fill(name);
  await page.getByLabel('Suite owner').fill('Dana');
  await page.getByLabel('Suite linked release').selectOption('REL-301');
  const created = page.waitForResponse((response) => response.url().endsWith('/api/v1/testing/suites') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Create test suite' }).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const suite = await response.json();
  expect(suite).toMatchObject({ name, applicationId: 'APP-101', releaseId: 'REL-301' });
  await page.getByRole('link', { name, exact: true }).click();
  const suites = page.waitForResponse((result) => result.url().includes('/api/v1/quality/releases/REL-301/suites?') && result.request().method() === 'GET');
  await page.getByRole('link', { name: /REL-301/ }).click();
  const lookup = await suites;
  expect(lookup.status()).toBe(200);
  let body = await lookup.json();
  while (!body.items.some((item) => item.id === suite.id) && body.offset + body.items.length < body.total) {
    const next = page.waitForResponse((result) => result.url().includes('/api/v1/quality/releases/REL-301/suites?') && result.request().method() === 'GET');
    await page.getByRole('button', { name: 'Next suites' }).click();
    const nextResponse = await next;
    expect(nextResponse.status()).toBe(200);
    body = await nextResponse.json();
  }
  expect(body.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: suite.id, name })]));
  await expect(page.getByRole('link', { name: `${name} · ${suite.id}` })).toHaveAttribute('href', `/test-suites/${suite.id}`);
  await page.getByRole('link', { name: `${name} · ${suite.id}` }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  expect(errors).toEqual([]);
});

test('navigate release, review, governance and sample outcomes', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  await page.getByRole('button', { name: 'HTH', exact: true }).click();
  const listing = page.waitForResponse((response) => response.url().includes('/api/v1/quality/releases?'));
  await page.getByRole('link', { name: 'Release Readiness', exact: true }).click();
  const firstPage = await listing;
  expect(firstPage.status()).toBe(200);
  let releases = await firstPage.json();
  while (!releases.items.some((item) => item.id === 'REL-301') && releases.offset + releases.items.length < releases.total) {
    const nextPage = page.waitForResponse((response) => response.url().includes('/api/v1/quality/releases?') && new URL(response.url()).searchParams.get('offset') === String(releases.offset + 100));
    await page.getByRole('button', { name: 'Next records' }).click();
    const nextResponse = await nextPage;
    expect(nextResponse.status()).toBe(200);
    releases = await nextResponse.json();
    await expect(page.getByText(`Showing records ${releases.offset + 1}–${releases.offset + releases.items.length} of ${releases.total}.`)).toBeVisible();
  }
  expect(releases.items).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'REL-301', name: 'Claims 24.4' })]));
  const releaseLink = page.getByRole('link', { name: 'Claims 24.4', exact: true });
  await expect(releaseLink).toHaveAttribute('href', '/releases/REL-301');
  await expect(releaseLink).toBeVisible();
  await releaseLink.evaluate((element) => element.scrollIntoView({ block: 'center', inline: 'center' }));
  let detail;
  try {
    [detail] = await Promise.all([
      page.waitForResponse((response) => response.url().endsWith('/api/v1/quality/releases/REL-301') && response.request().method() === 'GET', { timeout: 15000 }),
      releaseLink.click(),
    ]);
  } catch (failure) {
    const visiblePage = await page.locator('body').innerText({ timeout: 2000 }).catch((error) => `Unable to capture page text: ${error.message}`);
    await test.info().attach('release-click-diagnostics', {
      body: JSON.stringify({ url: page.url(), visiblePage, browserErrors: errors }, null, 2),
      contentType: 'application/json',
    }).catch((error) => console.error('Unable to attach release click diagnostics:', error));
    throw failure;
  }
  expect(detail.status()).toBe(200);
  const record = await detail.json();
  expect(record.gates).toHaveLength(16);
  const gateRow = page.getByRole('row').filter({ hasText: record.gates[13].id });
  await expect(gateRow).toBeVisible();
  await expect(gateRow).toContainText(record.gates[13].name);
  const suiteDetail = page.waitForResponse((response) => response.url().endsWith(`/api/v1/testing/test-suites/${record.suiteId}`));
  await page.getByRole('link', { name: new RegExp(record.suiteId) }).click();
  const suiteResponse = await suiteDetail;
  expect(suiteResponse.status()).toBe(200);
  const suite = await suiteResponse.json();
  expect(suite.id).toBe(record.suiteId);
  await expect(page.getByRole('heading', { name: suite.name })).toBeVisible();
  await page.goBack();
  await expect(gateRow).toBeVisible();
  await expect(gateRow).toContainText(record.gates[13].name);
  await page.getByLabel('Decision reason').fill('Reviewed sample evidence');
  const review = page.waitForResponse((response) => response.url().endsWith('/REL-301/review') && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save review' }).click();
  expect((await (await review).json()).reviewStatus).toBe('Approved');
  await page.reload();
  await expect(page.getByText('Reviewed sample evidence')).toBeVisible();
  const proceduresResponse = page.waitForResponse((response) => response.url().includes('/api/v1/quality/procedures?'));
  await page.getByRole('link', { name: 'Governance & Compliance' }).click();
  const firstProcedures = await proceduresResponse;
  expect(firstProcedures.status()).toBe(200);
  let procedures = await firstProcedures.json();
  while (!procedures.items.some((item) => item.name === 'Claims release evidence review') && procedures.offset + procedures.items.length < procedures.total) {
    const nextPage = page.waitForResponse((response) => response.url().includes('/api/v1/quality/procedures?') && new URL(response.url()).searchParams.get('offset') === String(procedures.offset + 100));
    await page.getByRole('button', { name: 'Next records' }).click();
    const nextResponse = await nextPage;
    expect(nextResponse.status()).toBe(200);
    procedures = await nextResponse.json();
    await expect(page.getByText(`Showing records ${procedures.offset + 1}–${procedures.offset + procedures.items.length} of ${procedures.total}.`)).toBeVisible();
  }
  expect(procedures.items).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Claims release evidence review' })]));
  await page.getByRole('link', { name: 'Claims release evidence review' }).click();
  await expect(page.getByText('Test results and review record')).toBeVisible();
  await page.getByRole('link', { name: '← Governance', exact: true }).click();
  await page.getByRole('link', { name: 'Post-deployment', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Post-deployment monitoring' })).toBeVisible();
  expect(errors).toEqual([]);
});
