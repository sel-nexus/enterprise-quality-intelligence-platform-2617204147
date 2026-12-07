import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import AdminSettings from './AdminSettings';

const setting = { id: 'feature-flag', category: 'Feature Flag Management', name: 'Quality insights preview', value: 'Illustrative insights', enabled: true };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('edits a setting and displays the saved audit event and local health', async () => {
  let current = { ...setting };
  let events = [];
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    if (options.method === 'PATCH') {
      const payload = JSON.parse(options.body);
      events = [{ eventId: '1', at: '2025-05-12', actor: payload.actor, name: current.name, before: { value: current.value, enabled: current.enabled }, after: { value: payload.value, enabled: payload.enabled } }];
      current = { ...current, ...payload };
      return ok(current);
    }
    if (url.includes('/settings')) return ok({ items: [current], total: 1 });
    if (url.includes('/audit')) return ok({ items: events, total: events.length });
    return ok({ api: 'reachable', database: 'reachable', settingsCount: 1, usersCount: 1, integrations: 'simulated; not checked', scheduler: 'simulated; no worker', notifications: 'simulated; no delivery' });
  }));
  const user = userEvent.setup();
  render(<AdminSettings admin actor="Platform Administrator" />);
  await user.click(await screen.findByText(/Feature Flag Management/));
  await user.clear(screen.getByLabelText('Value for Quality insights preview'));
  await user.type(screen.getByLabelText('Value for Quality insights preview'), 'Updated preview');
  await user.click(screen.getByRole('button', { name: 'Save setting Quality insights preview' }));
  expect(await screen.findByText(/Quality insights preview saved as a simulated setting/)).toBeInTheDocument();
  expect(await screen.findByText(/Illustrative insights \(enabled\) → Updated preview/)).toBeInTheDocument();
  expect(screen.getByText(/Database: reachable/)).toBeInTheDocument();
});

it('disables editing for other personas and reports a failed settings request', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (url.includes('/settings')) return ok({ items: [setting], total: 1 });
    if (url.includes('/audit')) return ok({ items: [], total: 0 });
    return ok({ api: 'reachable', database: 'reachable' });
  }));
  const { unmount } = render(<AdminSettings admin={false} actor="Auditor" />);
  await user.click(await screen.findByText(/Feature Flag Management/));
  expect(screen.getByRole('button', { name: 'Save setting Quality insights preview' })).toBeDisabled();
  unmount();
  vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('offline'); }));
  render(<AdminSettings admin actor="Platform Administrator" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
  expect(screen.getByRole('button', { name: 'Retry settings' })).toBeInTheDocument();
});

const failure = (detail) => ({ ok: false, status: 503, json: async () => ({ detail }) });
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

it('keeps an audit error visible when catalog and health finish, then retries and recovers', async () => {
  const catalog = deferred();
  const health = deferred();
  let auditCalls = 0;
  const fetchMock = vi.fn((url) => {
    if (url.includes('/settings')) return catalog.promise;
    if (url.includes('/health')) return health.promise;
    auditCalls += 1;
    return Promise.resolve(auditCalls === 1 ? failure('Audit unavailable') : ok({ items: [], total: 0 }));
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<AdminSettings admin actor="Admin" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Audit unavailable');
  await act(async () => {
    catalog.resolve(ok({ items: [setting], total: 1 }));
    health.resolve(ok({ api: 'reachable', database: 'reachable' }));
  });
  expect(screen.getByRole('alert')).toHaveTextContent('Audit unavailable');
  expect(screen.getByText(/Database: reachable/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Retry settings' }));
  expect(await screen.findByText('No setting changes recorded.')).toBeInTheDocument();
  expect(auditCalls).toBe(2);
  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
});

it.each([
  ['/settings', 'Catalog unavailable'],
  ['/health', 'Health unavailable'],
])('retains a %s failure when independent requests succeed', async (failedPath, message) => {
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (url.includes(failedPath)) return failure(message);
    if (url.includes('/settings')) return ok({ items: [setting], total: 1 });
    if (url.includes('/audit')) return ok({ items: [], total: 0 });
    return ok({ api: 'reachable', database: 'reachable' });
  }));
  render(<AdminSettings admin actor="Admin" />);
  expect(await screen.findByRole('alert')).toHaveTextContent(message);
  expect(await screen.findByText('No setting changes recorded.')).toBeInTheDocument();
  if (failedPath === '/settings') expect(await screen.findByText(/Database: reachable/)).toBeInTheDocument();
  else expect(await screen.findByText(/Feature Flag Management/)).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(message);
});

it('retains an outstanding health error when audit recovers on retry', async () => {
  let retry = false;
  const healthRetry = deferred();
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (url.includes('/settings')) return Promise.resolve(ok({ items: [setting], total: 1 }));
    if (url.includes('/audit')) return Promise.resolve(retry ? ok({ items: [], total: 0 }) : failure('Audit failed'));
    return retry ? healthRetry.promise : Promise.resolve(failure('Health failed'));
  }));
  const user = userEvent.setup();
  render(<AdminSettings admin actor="Admin" />);
  await waitFor(() => {
    expect(screen.getByRole('alert')).toHaveTextContent('Audit failed');
    expect(screen.getByRole('alert')).toHaveTextContent('Health failed');
  });
  retry = true;
  await user.click(screen.getByRole('button', { name: 'Retry settings' }));
  expect(await screen.findByText('No setting changes recorded.')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent('Health failed');
  expect(screen.getByRole('alert')).not.toHaveTextContent('Audit failed');
  await act(async () => { healthRetry.resolve(ok({ api: 'reachable', database: 'reachable' })); });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('retains a failed save draft and submits it on a subsequent save', async () => {
  let current = { ...setting };
  let saves = 0;
  const fetchMock = vi.fn(async (url, options = {}) => {
    if (options.method === 'PATCH') {
      saves += 1;
      if (saves === 1) return failure('Save failed');
      current = { ...current, ...JSON.parse(options.body) };
      return ok(current);
    }
    if (url.includes('/settings')) return ok({ items: [current], total: 1 });
    if (url.includes('/audit')) return ok({ items: [], total: 0 });
    return ok({ api: 'reachable', database: 'reachable' });
  });
  vi.stubGlobal('fetch', fetchMock);
  const user = userEvent.setup();
  render(<AdminSettings admin actor="Admin" />);
  await user.click(await screen.findByText(/Feature Flag Management/));
  const input = screen.getByLabelText('Value for Quality insights preview');
  await user.clear(input);
  await user.type(input, 'Unsaved draft');
  await user.click(screen.getByRole('button', { name: 'Save setting Quality insights preview' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Save failed');
  expect(input).toHaveValue('Unsaved draft');
  await user.click(screen.getByRole('button', { name: 'Save setting Quality insights preview' }));
  expect(await screen.findByText(/saved as a simulated setting/)).toBeInTheDocument();
  expect(saves).toBe(2);
  expect(current.value).toBe('Unsaved draft');
  expect(input).toHaveValue('Unsaved draft');
});

it('requests and displays both audit pages and respects pagination boundaries', async () => {
  const offsets = [];
  const event = (id) => ({ eventId: id, at: '2025-05-12', actor: 'Admin', name: setting.name, before: { value: 'old', enabled: true }, after: { value: id, enabled: true } });
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (url.includes('/settings')) return ok({ items: [setting], total: 1 });
    if (url.includes('/audit')) {
      const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
      offsets.push(offset);
      return ok({ items: offset === 0 ? Array.from({ length: 20 }, (_, i) => event(`first-${i}`)) : [event('last-event')], total: 21 });
    }
    return ok({ api: 'reachable', database: 'reachable' });
  }));
  const user = userEvent.setup();
  render(<AdminSettings admin actor="Admin" />);
  expect(await screen.findByText('1–20 of 21')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Previous audit page' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Next audit page' }));
  expect(await screen.findByText('21–21 of 21')).toBeInTheDocument();
  expect(screen.getByText(/last-event/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next audit page' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Previous audit page' }));
  expect(await screen.findByText('1–20 of 21')).toBeInTheDocument();
  expect(offsets).toEqual([0, 20, 0]);
});

it('ignores a late audit page after navigating back', async () => {
  const delayedPage = deferred();
  const event = (id) => ({ eventId: id, at: '2025-05-12', actor: 'Admin', name: setting.name, before: { value: 'old', enabled: true }, after: { value: id, enabled: true } });
  let firstPageCalls = 0;
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (url.includes('/settings')) return Promise.resolve(ok({ items: [setting], total: 1 }));
    if (url.includes('/audit')) {
      const offset = Number(new URL(url, 'http://localhost').searchParams.get('offset'));
      if (offset === 20) return delayedPage.promise;
      firstPageCalls += 1;
      return Promise.resolve(ok({ items: Array.from({ length: 20 }, (_, i) => event(`page-one-${i}`)), total: 21 }));
    }
    return Promise.resolve(ok({ api: 'reachable', database: 'reachable' }));
  }));
  const user = userEvent.setup();
  render(<AdminSettings admin actor="Admin" />);
  expect(await screen.findByText('1–20 of 21')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next audit page' }));
  await user.click(screen.getByRole('button', { name: 'Previous audit page' }));
  await waitFor(() => expect(firstPageCalls).toBe(2));
  await act(async () => { delayedPage.resolve(ok({ items: [event('stale-page-two')], total: 21 })); });
  expect(screen.getByText('1–20 of 21')).toBeInTheDocument();
  expect(screen.queryByText(/stale-page-two/)).not.toBeInTheDocument();
  expect(screen.getByText(/page-one-0/)).toBeInTheDocument();
});

it('ignores stale catalog and audit results after retry, including stale errors', async () => {
  const oldCatalog = deferred();
  const oldAudit = deferred();
  let settingsCalls = 0;
  let auditCalls = 0;
  let healthCalls = 0;
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (url.includes('/settings')) {
      settingsCalls += 1;
      return settingsCalls === 1 ? oldCatalog.promise : Promise.resolve(ok({ items: [setting], total: 1 }));
    }
    if (url.includes('/audit')) {
      auditCalls += 1;
      return auditCalls === 1 ? oldAudit.promise : Promise.resolve(ok({ items: [], total: 0 }));
    }
    healthCalls += 1;
    return Promise.resolve(healthCalls === 1 ? failure('Health failed') : ok({ api: 'reachable', database: 'reachable' }));
  }));
  const user = userEvent.setup();
  render(<AdminSettings admin actor="Admin" />);
  expect(await screen.findByRole('alert')).toHaveTextContent('Health failed');
  await user.click(screen.getByRole('button', { name: 'Retry settings' }));
  expect(await screen.findByText(/Feature Flag Management/)).toBeInTheDocument();
  expect(await screen.findByText('No setting changes recorded.')).toBeInTheDocument();
  await act(async () => {
    oldCatalog.resolve(ok({ items: [{ ...setting, name: 'Stale catalog' }], total: 1 }));
    oldAudit.resolve(failure('Stale audit error'));
  });
  expect(screen.queryByText(/Stale catalog/)).not.toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
