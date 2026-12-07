import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import Environments from './Environments';
import { WorkspaceProvider, useWorkspace } from '../context/WorkspaceContext';
import { STORAGE_KEY } from '../data/store';

const item = { linkedApplication: { id: 'APP-101', name: 'Claims Hub' }, linkedRelease: { id: 'REL-301', name: 'Claims 24.4', deploymentStatus: 'Planned' }, id: 'ENV-001', name: 'Claims Hub QA', type: 'QA', segment: 'Insurance', applicationId: 'APP-101', application: 'Claims Hub', owner: 'Maya', releaseId: 'REL-301', currentRelease: 'Claims 24.4', availability: 'Available', health: 'Healthy', readiness: 'Ready', dataRefreshStatus: 'Ready', lastRefreshDate: '2025-05-01', activeUsers: 2, maintenanceWindow: 'Sunday', capacity: 'Shared', dependencies: 'Sample service', monitoringLink: null, incidentHistory: ['No incidents'], reservations: [], history: [] };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.localStorage.removeItem(STORAGE_KEY); });

function PersonaSwitcher() {
  const { workspace, update } = useWorkspace();
  return <label>Demo persona<select value={workspace.persona} onChange={(event) => update({ persona: event.target.value })}>
    <option>Executive Leadership</option><option>Read Only User</option>
  </select></label>;
}

it('shows linked inventory and sends a reservation to the backend', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn(async (url, options) => ok(options?.method === 'POST' ? item : { items: [item], total: 1 }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Claims Hub' })).toHaveAttribute('href', '/applications/APP-101');
  expect(screen.getByRole('link', { name: 'Claims 24.4' })).toHaveAttribute('href', '/releases/REL-301');
  expect(screen.getByText(/not proof of current deployment/)).toBeInTheDocument();
  expect(screen.getByText('Not connected')).toBeInTheDocument();
  expect(screen.getByLabelText('Environment', { exact: true })).toHaveAttribute('aria-label', 'Environment');
  expect(screen.getByLabelText('Data refresh status')).toHaveAttribute('aria-label', 'Data refresh status');
  await user.type(screen.getByLabelText('Purpose'), 'Regression');
  await user.type(screen.getByLabelText('Start'), '2030-01-01T10:00');
  await user.type(screen.getByLabelText('End'), '2030-01-01T11:00');
  await user.click(screen.getByRole('button', { name: 'Reserve' }));
  expect(await screen.findByText(/Reservation recorded/)).toBeInTheDocument();
  expect(fetcher.mock.calls.some(([url, options]) => url.includes('/ENV-001/reservations') && JSON.parse(options.body).actor === 'Demo User')).toBe(true);
});

it('labels unresolved identities instead of creating broken links', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ok({ items: [{ ...item, linkedApplication: null, linkedRelease: null }], total: 1 })));
  render(<MemoryRouter><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByText('Claims Hub (unlinked)')).toBeInTheDocument();
  expect(screen.getByText('Claims 24.4 (unlinked)')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Claims Hub' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Claims 24.4' })).not.toBeInTheDocument();
});

it('applies an application filter from the URL', async () => {
  const fetcher = vi.fn(async () => ok({ items: [item], total: 1 }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter initialEntries={['/environments?applicationId=APP-101']}><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByText('Application filter: APP-101', { exact: false })).toBeInTheDocument();
  expect(fetcher.mock.calls[0][0]).toContain('applicationId=APP-101');
});

it('keeps the later page and selected environment when changing the selection', async () => {
  const user = userEvent.setup();
  const inventory = Array.from({ length: 22 }, (_, index) => ({ ...item, id: `ENV-${index}`, name: `Environment ${index}` }));
  const fetcher = vi.fn(async (url) => {
    const params = new URL(url, 'http://localhost').searchParams;
    const offset = Number(params.get('offset'));
    return ok({ items: inventory.slice(offset, offset + 10), total: inventory.length });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  await screen.findByText('1–10 of 22');
  await user.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByText('11–20 of 22');
  await user.selectOptions(screen.getByLabelText('Environment', { exact: true }), 'ENV-15');
  expect(await screen.findByRole('heading', { name: 'Environment 15' })).toBeInTheDocument();
  expect(screen.getByText('11–20 of 22')).toBeInTheDocument();
  expect(screen.getByLabelText('Environment', { exact: true })).toHaveValue('ENV-15');
  expect(new URL(fetcher.mock.calls.at(-1)[0], 'http://localhost').searchParams.get('offset')).toBe('10');
  await user.selectOptions(screen.getByLabelText('Availability', { exact: true }), 'Available');
  expect(await screen.findByText('1–10 of 22')).toBeInTheDocument();
});

it('keeps inventory readable but disables mutation controls for a read-only persona', async () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ persona: 'Read Only User' }));
  const fetcher = vi.fn(async () => ok({ items: [item], total: 1 }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByRole('link', { name: 'Claims Hub' })).toBeInTheDocument();
  expect(screen.getByText('No reservations recorded.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reserve' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save assessment' })).toBeDisabled();
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
});

it('rejects programmatic submissions after switching personas with filled forms', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn(async () => ok({ items: [item], total: 1 }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><WorkspaceProvider><PersonaSwitcher /><Environments /></WorkspaceProvider></MemoryRouter>);
  await screen.findByRole('link', { name: 'Claims Hub' });
  await user.type(screen.getByLabelText('Purpose'), 'Regression');
  await user.type(screen.getByLabelText('Start'), '2030-01-01T10:00');
  await user.type(screen.getByLabelText('End'), '2030-01-01T11:00');
  await user.type(screen.getByLabelText('Assessment note'), 'Checked manually');
  await user.selectOptions(screen.getByLabelText('Demo persona'), 'Read Only User');
  fireEvent.submit(screen.getByRole('button', { name: 'Reserve' }).closest('form'));
  fireEvent.submit(screen.getByRole('button', { name: 'Save assessment' }).closest('form'));
  expect(fetcher.mock.calls.filter(([, options]) => options?.method === 'POST')).toHaveLength(0);
  expect(screen.getByRole('button', { name: 'Reserve' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save assessment' })).toBeDisabled();
});

it('shows loading, service errors, retry and empty results', async () => {
  const user = userEvent.setup();
  let resolve;
  vi.stubGlobal('fetch', vi.fn().mockImplementationOnce(() => new Promise((done) => { resolve = done; })).mockResolvedValueOnce(ok({ items: [], total: 0 })));
  render(<MemoryRouter><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  expect(screen.getByText('Loading environments…')).toBeInTheDocument();
  resolve({ ok: false, status: 503, json: async () => ({ detail: 'Inventory unavailable' }) });
  expect(await screen.findByRole('alert')).toHaveTextContent('Inventory unavailable');
  await user.click(screen.getByRole('button', { name: 'Retry inventory' }));
  expect(await screen.findByText('No environments match this page.')).toBeInTheDocument();
});

it('surfaces conflicts and does not overwrite the selected record', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn(async (url, options) => options?.method === 'POST' ? { ok: false, status: 409, json: async () => ({ detail: 'Reservation conflicts' }) } : ok({ items: [item], total: 1 })));
  render(<MemoryRouter><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  await screen.findByRole('link', { name: 'Claims Hub' });
  await user.type(screen.getByLabelText('Purpose'), 'Regression');
  await user.type(screen.getByLabelText('Start'), '2030-01-01T10:00');
  await user.type(screen.getByLabelText('End'), '2030-01-01T11:00');
  await user.click(screen.getByRole('button', { name: 'Reserve' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Reservation conflicts');
  expect(screen.getByText('No reservations recorded.')).toBeInTheDocument();
});

it('saves a manual assessment and displays server validation failures', async () => {
  const user = userEvent.setup();
  let reject = false;
  const fetcher = vi.fn(async (url, options) => {
    if (options?.method === 'POST') return reject ? { ok: false, status: 409, json: async () => ({ detail: 'Assessment rejected' }) } : ok(item);
    return ok({ items: [item], total: 1 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><WorkspaceProvider><Environments /></WorkspaceProvider></MemoryRouter>);
  await screen.findByRole('link', { name: 'Claims Hub' });
  await user.type(screen.getByLabelText('Assessment note'), 'Checked manually');
  await user.click(screen.getByRole('button', { name: 'Save assessment' }));
  expect(await screen.findByText('Manual readiness assessment recorded.')).toBeInTheDocument();
  expect(fetcher.mock.calls.some(([url, options]) => url.includes('/ENV-001/readiness') && JSON.parse(options.body).note === 'Checked manually')).toBe(true);
  reject = true;
  await user.click(screen.getByRole('button', { name: 'Save assessment' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Assessment rejected');
});
