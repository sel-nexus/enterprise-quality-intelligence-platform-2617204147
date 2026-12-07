import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import Reporting from './Reporting';

const definition = { key: 'executive', name: 'Executive', description: 'Stored applications', columns: [{ key: 'id', label: 'Application ID' }, { key: 'name', label: 'Application' }], filters: [{ key: 'segment', label: 'Segment' }] };
const release = { key: 'release', name: 'Release', description: 'Stored releases', columns: [{ key: 'id', label: 'Release ID' }, { key: 'name', label: 'Release' }], filters: [] };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('navigates reports, filters rows, selects columns and simulates a page export', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn(async (url) => {
    if (url.includes('/catalog')) return ok([definition, release]);
    if (url.includes('/release?')) return ok({ report: release, items: [{ id: 'REL-301', name: 'Claims 24.4' }], total: 1 });
    return ok({ report: definition, items: [{ id: 'APP-101', name: 'Claims Hub' }], total: 1 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><Reporting /></MemoryRouter>);
  expect(await screen.findByText('Claims Hub')).toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Segment'), 'Insurance');
  expect(await screen.findByText('Claims Hub')).toBeInTheDocument();
  expect(fetcher.mock.calls.some(([url]) => url.includes('segment=Insurance'))).toBe(true);
  await user.click(screen.getByRole('checkbox', { name: 'Application ID' }));
  expect(screen.queryByRole('columnheader', { name: 'Application ID' })).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Export format'), 'Power BI');
  await user.click(screen.getByRole('button', { name: 'Simulate export' }));
  expect(screen.getByText(/would export 1 rows from this page as Power BI/)).toBeInTheDocument();
  expect(screen.getByText(/No file or external connection was created/)).toBeInTheDocument();
  await user.click(within(screen.getByRole('navigation', { name: 'Report domains' })).getByRole('link', { name: 'Release' }));
  expect(await screen.findByText('Claims 24.4')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Release' })).toHaveAttribute('aria-current', 'page');
});

it('shows loading, error, retry and empty response', async () => {
  const user = userEvent.setup();
  let resolve;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok([definition])).mockImplementationOnce(() => new Promise((done) => { resolve = done; })).mockResolvedValueOnce(ok([definition])).mockResolvedValueOnce(ok({ report: definition, items: [], total: 0 })));
  render(<MemoryRouter><Reporting /></MemoryRouter>);
  expect(await screen.findByText('Loading report records…')).toBeInTheDocument();
  resolve({ ok: false, status: 503, json: async () => ({ detail: 'Reports unavailable' }) });
  expect(await screen.findByRole('alert')).toHaveTextContent('Reports unavailable');
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/No matching records/)).toBeInTheDocument();
});

it('retries a failed catalog and loads its report', async () => {
  const user = userEvent.setup();
  let resolveCatalog;
  const catalog = new Promise((resolve) => { resolveCatalog = resolve; });
  const fetcher = vi.fn((url) => {
    if (url.includes('/catalog')) return catalog;
    return Promise.resolve(ok({ report: definition, items: [{ id: 'APP-101', name: 'Claims Hub' }], total: 1 }));
  });
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><Reporting /></MemoryRouter>);
  expect(screen.getByText('Loading report catalog…')).toHaveAttribute('role', 'status');
  await act(async () => resolveCatalog({ ok: false, status: 503, json: async () => ({ detail: 'Catalog unavailable' }) }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Catalog unavailable');
  expect(fetcher.mock.calls.some(([url]) => url.includes('/view/'))).toBe(false);
  fetcher.mockImplementation((url) => Promise.resolve(url.includes('/catalog')
    ? ok([definition])
    : ok({ report: definition, items: [{ id: 'APP-101', name: 'Claims Hub' }], total: 1 })));
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Claims Hub')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(fetcher.mock.calls.filter(([url]) => url.includes('/catalog'))).toHaveLength(2);
});

it('shows an unavailable domain and lets the user select a known report', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn(async (url) => url.includes('/catalog')
    ? ok([definition, release])
    : ok({ report: definition, items: [{ id: 'APP-101', name: 'Claims Hub' }], total: 1 }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter initialEntries={['/reports?domain=unknown']}><Reporting /></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('Report unavailable. Select a domain above.');
  expect(fetcher.mock.calls.some(([url]) => url.includes('/view/'))).toBe(false);
  await user.click(screen.getByRole('link', { name: 'Executive' }));
  expect(await screen.findByText('Claims Hub')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('ignores an older report response after switching domains', async () => {
  const user = userEvent.setup();
  let resolveOld;
  const oldReport = new Promise((resolve) => { resolveOld = resolve; });
  vi.stubGlobal('fetch', vi.fn((url) => {
    if (url.includes('/catalog')) return Promise.resolve(ok([definition, release]));
    if (url.includes('/executive?')) return oldReport;
    return Promise.resolve(ok({ report: release, items: [{ id: 'REL-301', name: 'Current release' }], total: 1 }));
  }));
  render(<MemoryRouter><Reporting /></MemoryRouter>);
  expect(await screen.findByText('Loading report records…')).toBeInTheDocument();
  await user.click(screen.getByRole('link', { name: 'Release' }));
  expect(await screen.findByText('Current release')).toBeInTheDocument();
  await act(async () => resolveOld(ok({ report: definition, items: [{ id: 'APP-OLD', name: 'Stale application' }], total: 1 })));
  expect(screen.getByText('Current release')).toBeInTheDocument();
  expect(screen.queryByText('Stale application')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Release' })).toHaveAttribute('aria-current', 'page');
});
