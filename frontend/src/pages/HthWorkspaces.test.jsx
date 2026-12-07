import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { WorkspaceProvider, useWorkspace } from '../context/WorkspaceContext';
import HthWorkspaces from './HthWorkspaces';

const app = { id: 'APP-101', name: 'Claims Hub', segment: 'Insurance', owner: 'Maya Patel' };
const suite = { id: 'SUITE-201', name: 'Claims regression suite', applicationId: app.id, owner: 'Maya Patel', environment: 'QA', data: 'Masked', approval: 'Approved' };
const run = { id: 'EX-501', applicationId: app.id, status: 'Failed', failure: 'Validation mismatch', environment: 'QA', date: '2025-05-12' };
const release = { id: 'REL-301', name: 'Claims 24.4', application: app.name, applicationId: app.id, segment: app.segment, gateStatus: 'Warning', recommendation: 'Ready with Risk', defects: ['DEF-401'], openDefects: 3, unitResults: 'Sample unit results', codeCoverage: 'Sample reference only' };
const defect = { id: 'DEF-401', title: 'Claim adjustment rounding mismatch', applicationId: app.id, releaseId: release.id, executionId: run.id, status: 'Open', severity: 'Medium', owner: app.owner, description: 'Fictional defect' };
const unit = { id: 'UNIT-601', name: 'Claims validation unit test', applicationId: app.id, releaseId: release.id, executionId: run.id, status: 'Passed', framework: 'JUnit', durationMs: 128, date: '2025-05-12', details: 'Expected adjustment returned', source: 'Fictional sample' };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

function api() {
  return vi.fn(async (url) => {
    if (url.includes('/profiles/')) return ok({ name: 'Maya Patel' });
    if (url.endsWith('/applications/APP-101')) return ok(app);
    if (url.endsWith('/testing/defects/DEF-401')) return ok(defect);
    if (url.endsWith('/testing/unit-results/UNIT-601')) return ok(unit);
    const items = url.includes('/applications?') ? [app] : url.includes('/test-suites?') ? [suite] : url.includes('/test-assets?') ? [{ id: 'TC-1', name: 'Claims case', applicationId: app.id, suiteId: suite.id, owner: 'Maya Patel', automation: 'Manual', status: 'Active' }] : url.includes('/executions?') ? [run] : url.includes('/schedules?') ? [{ id: 'SCH-1', name: 'Claims weekly', applicationId: app.id, owner: 'Maya Patel', status: 'Active', frequency: 'Weekly', time: '08:00', timezone: 'UTC', environment: 'QA' }] : url.includes('/quality/releases?') ? [release] : url.includes('/testing/defects?') ? [defect] : url.includes('/testing/unit-results?') ? [unit] : [];
    const params = new URL(url, 'http://localhost').searchParams;
    const filtered = url.includes('/testing/defects?') || url.includes('/testing/unit-results?')
      ? items.filter((item) => (!params.get('status') || item.status === params.get('status')) && (!params.get('search') || JSON.stringify(item).toLowerCase().includes(params.get('search').toLowerCase())) && (!params.get('segment') || params.get('segment') === app.segment)) : items;
    return ok({ items: filtered, total: filtered.length });
  });
}
function page(view, entry = '/') {
  return render(<MemoryRouter initialEntries={[entry]}><WorkspaceProvider><HthWorkspaces view={view} /></WorkspaceProvider></MemoryRouter>);
}
beforeEach(() => { localStorage.clear(); vi.stubGlobal('fetch', api()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('HTH workspaces', () => {
  it('renders analytics from loaded testing data with working investigation links', async () => {
    page('analytics');
    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
    expect(screen.getByText('Executions in sample').parentElement).toHaveTextContent('1');
    expect(screen.getByRole('link', { name: 'Review triage' })).toHaveAttribute('href', '/hth/triage');
    expect(screen.getByText(/at most the first 100/)).toBeInTheDocument();
  });
  it('filters applications and gives an empty state for no matches', async () => {
    const user = userEvent.setup();
    page('applications');
    expect(await screen.findByRole('link', { name: 'Claims Hub' })).toHaveAttribute('href', '/applications/APP-101');
    await user.type(screen.getByLabelText('Search records'), 'missing');
    expect(screen.getByText('No applications match this segment or search.')).toBeInTheDocument();
  });
  it('loads testing records scoped to the selected application', async () => {
    const user = userEvent.setup();
    const fetcher = api();
    vi.stubGlobal('fetch', fetcher);
    page('executions');
    await user.selectOptions(await screen.findByLabelText('Application scope'), 'APP-101');
    expect(await screen.findByText(/Validation mismatch/)).toBeInTheDocument();
    expect(fetcher.mock.calls.some(([url]) => url.includes('/executions?') && url.includes('applicationId=APP-101'))).toBe(true);
  });
  it('shows scoped records for an application beyond the first 100 while honoring segment', async () => {
    const later = { id: 'APP-1010', name: 'Later app', segment: 'Insurance', owner: 'Dana' };
    const first = Array.from({ length: 100 }, (_, i) => ({ id: `FIRST-${i}`, name: `First ${i}`, segment: 'Insurance', owner: 'Dana' }));
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.endsWith('/applications/APP-1010')) return ok(later);
      const items = url.includes('/applications?') ? first : url.includes('/executions?') ? [{ ...run, applicationId: later.id }] : [];
      return ok({ items, total: url.includes('/applications?') ? 101 : items.length });
    }));
    page('executions', '/hth/executions-triage?applicationId=APP-1010');
    expect(await screen.findByText(/Validation mismatch/)).toHaveTextContent('Later app');
    expect(screen.getByLabelText('Application scope')).toHaveValue('APP-1010');
    expect(screen.getByText(/more records exist/)).toBeInTheDocument();
  });
  it.each(['triage'])('loads releases for a selected application beyond the unfiltered first page in %s', async (view) => {
    const first = Array.from({ length: 100 }, (_, i) => ({ ...release, id: `REL-FIRST-${i}`, applicationId: `FIRST-${i}` }));
    const fetcher = vi.fn(async (url) => {
      if (url.includes('/quality/releases?')) {
        const scoped = new URL(url, 'http://localhost').searchParams.get('applicationId') === app.id;
        return ok({ items: scoped ? [release] : first, total: scoped ? 1 : 101 });
      }
      return api()(url);
    });
    vi.stubGlobal('fetch', fetcher);
    page(view, '/?applicationId=APP-101');
    expect(await screen.findByRole('link', { name: release.name })).toHaveAttribute('href', '/releases/REL-301');
    expect(fetcher.mock.calls.some(([url]) => url.includes('/quality/releases?') && url.includes('applicationId=APP-101'))).toBe(true);
  });
  it('ignores a stale release response after the application scope changes', async () => {
    const user = userEvent.setup();
    let resolveOld;
    const pending = new Promise((resolve) => { resolveOld = resolve; });
    const other = { ...app, id: 'APP-OTHER', name: 'Other app' };
    const otherRelease = { ...release, id: 'REL-OTHER', name: 'Other release', applicationId: other.id };
    const fetcher = vi.fn((url) => {
      if (url.includes('/quality/releases?')) {
        if (!url.includes('applicationId=APP-OTHER')) return pending;
        return Promise.resolve(ok({ items: [otherRelease], total: 1 }));
      }
      const items = url.includes('/applications?') ? [app, other] : [];
      return Promise.resolve(ok({ items, total: items.length }));
    });
    vi.stubGlobal('fetch', fetcher);
    function Navigator() {
      const navigate = useNavigate();
      return <><button onClick={() => navigate('?applicationId=APP-OTHER')}>Change scope</button><HthWorkspaces view="triage" /></>;
    }
    render(<MemoryRouter initialEntries={['/?applicationId=APP-101']}><WorkspaceProvider><Navigator /></WorkspaceProvider></MemoryRouter>);
    await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes('/quality/releases?') && url.includes('applicationId=APP-101'))).toBe(true));
    await user.click(screen.getByRole('button', { name: 'Change scope' }));
    expect(await screen.findByRole('link', { name: 'Other release' })).toBeInTheDocument();
    await act(async () => resolveOld(ok({ items: [release], total: 1 })));
    expect(screen.getByRole('link', { name: 'Other release' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: release.name })).not.toBeInTheDocument();
  });
  it('does not expose a scoped later application outside the selected segment', async () => {
    localStorage.setItem('eqip.workspace.v1', JSON.stringify({ segment: 'CenterWell' }));
    const later = { ...app, id: 'APP-LATE', name: 'Later app' };
    const live = api();
    vi.stubGlobal('fetch', (url, options) => url.endsWith('/applications/APP-LATE') ? Promise.resolve(ok(later))
      : url.includes('/executions?') ? Promise.resolve(ok({ items: [{ ...run, applicationId: later.id }], total: 1 })) : live(url, options));
    page('executions', '/hth/executions-triage?applicationId=APP-LATE');
    expect(await screen.findByText('No failed or blocked executions match this search.')).toBeInTheDocument();
    expect(screen.queryByText(/Validation mismatch/)).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Later app' })).not.toBeInTheDocument();
  });
  it('shows a missing selected application as an error instead of silently hiding records', async () => {
    const live = api();
    vi.stubGlobal('fetch', vi.fn((url, options) => url.endsWith('/applications/missing')
      ? Promise.resolve({ ok: false, status: 404, json: async () => ({ detail: 'Application not found' }) })
      : live(url, options)));
    page('executions', '/hth/executions-triage?applicationId=missing');
    expect(await screen.findByRole('alert')).toHaveTextContent('Application not found');
  });
  it('reports a selected application with an empty detail response', async () => {
    const live = api();
    vi.stubGlobal('fetch', (url, options) => url.endsWith('/applications/missing')
      ? Promise.resolve({ ok: true, status: 204 }) : live(url, options));
    page('executions', '/hth/executions-triage?applicationId=missing');
    expect(await screen.findByRole('alert')).toHaveTextContent('Application not found');
  });
  it('ignores a stale operations response after the application scope changes', async () => {
    const user = userEvent.setup();
    let resolveOld;
    const pending = new Promise((resolve) => { resolveOld = resolve; });
    const other = { ...app, id: 'APP-OTHER', name: 'Other app' };
    vi.stubGlobal('fetch', (url) => {
      if (url.includes('/executions?') && url.includes('applicationId=APP-101')) return pending;
      const items = url.includes('/applications?') ? [app, other]
        : url.includes('/executions?') && url.includes('applicationId=APP-OTHER') ? [{ ...run, id: 'EX-OTHER', applicationId: other.id, failure: 'Other failure' }] : [];
      return Promise.resolve(ok({ items, total: items.length }));
    });
    function Navigator() {
      const navigate = useNavigate();
      return <><button onClick={() => navigate('?applicationId=APP-OTHER')}>Change scope</button><HthWorkspaces view="executions" /></>;
    }
    render(<MemoryRouter initialEntries={['/?applicationId=APP-101']}><WorkspaceProvider><Navigator /></WorkspaceProvider></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Change scope' }));
    expect(await screen.findByText(/Other failure/)).toBeInTheDocument();
    await act(async () => resolveOld(ok({ items: [run], total: 1 })));
    expect(screen.getByText(/Other failure/)).toBeInTheDocument();
    expect(screen.queryByText(/Validation mismatch/)).not.toBeInTheDocument();
  });
  it('links failed executions and release gates in triage', async () => {
    page('triage');
    expect(await screen.findByRole('link', { name: 'EX-501' })).toHaveAttribute('href', '/executions/EX-501');
    expect(screen.getByText(/Validation mismatch/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Claims 24.4' })).toHaveAttribute('href', '/releases/REL-301');
  });
  it('shows only matching failure reasons and supports empty triage search', async () => {
    const user = userEvent.setup();
    page('executions');
    expect(await screen.findByText(/Validation mismatch/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search records'), 'absent');
    expect(screen.getByText('No failed or blocked executions match this search.')).toBeInTheDocument();
  });
  it('matches assignments to the profile owner and labels its limitations', async () => {
    page('assignments');
    expect(await screen.findByText(/Exact owner-name match for Maya Patel/)).toBeInTheDocument();
    expect(screen.getByText(/Claims case/)).toBeInTheDocument();
    expect(screen.getByText(/Claims weekly/)).toBeInTheDocument();
  });
  it('uses deterministic suggestions without claiming real AI', async () => {
    page('ai');
    expect(await screen.findByText(/no AI model is running/)).toBeInTheDocument();
    expect(screen.getByText(/1 manual assets/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Review manual test cases' })).toHaveAttribute('href', '/hth/tests?disposition=Manual');
  });
  it('shows filterable defect and unit records with linked details and simulation limits', async () => {
    const user = userEvent.setup();
    const first = page('defects');
    await user.click(await screen.findByRole('link', { name: /DEF-401/ }));
    expect(await screen.findByText(/Severity: Medium/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Release REL-301' })).toHaveAttribute('href', '/releases/REL-301');
    expect(screen.getByRole('link', { name: 'Execution EX-501' })).toHaveAttribute('href', '/executions/EX-501');
    expect(screen.getByText(/no external tracker/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Status'), 'Closed');
    expect(await screen.findByText(/No records match these filters/)).toBeInTheDocument();
    first.unmount();
    page('units');
    await user.click(await screen.findByRole('link', { name: /UNIT-601/ }));
    expect(await screen.findByText('Expected adjustment returned')).toBeInTheDocument();
    expect(screen.getByText(/Framework: JUnit/)).toHaveTextContent('128 ms');
    await user.type(screen.getByLabelText('Search records'), 'absent');
    expect(await screen.findByText(/No records match these filters/)).toBeInTheDocument();
  });
  it('surfaces an inventory failure and retries without substituting sample data', async () => {
    const user = userEvent.setup();
    const live = api();
    let failed = true;
    vi.stubGlobal('fetch', (url, options) => url.includes('/testing/defects?') && failed
      ? Promise.resolve({ ok: false, status: 503, json: async () => ({ detail: 'Inventory unavailable' }) }) : live(url, options));
    page('defects');
    expect(await screen.findByRole('alert')).toHaveTextContent('Inventory unavailable');
    expect(screen.queryByRole('link', { name: /DEF-401/ })).not.toBeInTheDocument();
    failed = false;
    await user.click(screen.getByRole('button', { name: 'Retry inventory' }));
    expect(await screen.findByRole('link', { name: /DEF-401/ })).toBeInTheDocument();
  });
  it.each([['defects', 'defects', defect], ['units', 'unit-results', unit]])('paginates and searches the complete %s inventory', async (view, kind, record) => {
    const user = userEvent.setup();
    const live = api();
    const later = { ...record, id: 'ZZ-LATER', title: 'Rare match', name: 'Rare match' };
    const fetcher = vi.fn((url, options) => {
      if (url.includes(`/testing/${kind}?`)) {
        const query = new URL(url, 'http://localhost').searchParams;
        const items = query.get('search') ? [later] : query.get('offset') === '100' ? [later] : [record];
        return Promise.resolve(ok({ items, total: query.get('search') ? 1 : 101 }));
      }
      return live(url, options);
    });
    vi.stubGlobal('fetch', fetcher);
    page(view, '/?applicationId=APP-101');
    await screen.findByRole('link', { name: new RegExp(record.id) });
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    expect(await screen.findByRole('link', { name: /ZZ-LATER/ })).toBeInTheDocument();
    expect(screen.getByText(/101–101 of 101/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search records'), 'rare');
    await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes(`/testing/${kind}?`) && url.includes('search=rare') && url.includes('offset=0') && url.includes('applicationId=APP-101'))).toBe(true));
    expect(await screen.findByText(/1–1 of 1/)).toBeInTheDocument();
    expect(screen.getByLabelText('Application scope')).toHaveValue('APP-101');
  });
  it('loads unscoped detail for an application beyond the first 100 and checks its segment', async () => {
    const later = { ...app, id: 'APP-LATE', name: 'Later app' };
    const laterDefect = { ...defect, applicationId: later.id };
    const live = api();
    vi.stubGlobal('fetch', (url, options) => url.endsWith('/applications/APP-LATE') ? Promise.resolve(ok(later))
      : url.endsWith('/testing/defects/DEF-401') ? Promise.resolve(ok(laterDefect)) : live(url, options));
    const first = page('defects', '/?record=DEF-401');
    expect(await screen.findByText(/Severity: Medium/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Application APP-LATE' })).toBeInTheDocument();
    first.unmount();
    localStorage.setItem('eqip.workspace.v1', JSON.stringify({ segment: 'CenterWell' }));
    page('defects', '/?record=DEF-401');
    expect(await screen.findByText(/outside the selected application or segment/)).toBeInTheDocument();
    expect(screen.queryByText(/Severity: Medium/)).not.toBeInTheDocument();
  });
  it.each(['record', 'application'])('retries a failed detail %s request independently of inventory', async (failurePoint) => {
    const user = userEvent.setup();
    const live = api();
    let failed = true;
    const fetcher = vi.fn((url, options) => failed && (failurePoint === 'record' ? url.endsWith('/testing/defects/DEF-401') : url.endsWith('/applications/APP-101'))
      ? Promise.resolve({ ok: false, status: 503, json: async () => ({ detail: 'Detail unavailable' }) }) : live(url, options));
    vi.stubGlobal('fetch', fetcher);
    page('defects', '/?record=DEF-401');
    expect(await screen.findByRole('alert')).toHaveTextContent('Detail unavailable');
    const listCalls = fetcher.mock.calls.filter(([url]) => url.includes('/testing/defects?')).length;
    failed = false;
    await user.click(screen.getByRole('button', { name: 'Retry detail' }));
    expect(await screen.findByText(/Severity: Medium/)).toBeInTheDocument();
    expect(fetcher.mock.calls.filter(([url]) => url.includes('/testing/defects?'))).toHaveLength(listCalls);
  });
  it('ignores stale inventory and detail responses after navigation changes scope', async () => {
    const user = userEvent.setup();
    let resolveList;
    let resolveApp;
    const oldList = new Promise((resolve) => { resolveList = resolve; });
    const oldApp = new Promise((resolve) => { resolveApp = resolve; });
    const other = { ...app, id: 'APP-OTHER', name: 'Other app' };
    const otherDefect = { ...defect, id: 'DEF-OTHER', title: 'Other defect', applicationId: other.id };
    const live = api();
    vi.stubGlobal('fetch', (url, options) => {
      if (url.endsWith('/applications/APP-101')) return oldApp;
      if (url.endsWith('/applications/APP-OTHER')) return Promise.resolve(ok(other));
      if (url.endsWith('/testing/defects/DEF-OTHER')) return Promise.resolve(ok(otherDefect));
      if (url.includes('/testing/defects?')) return url.includes('applicationId=APP-OTHER')
        ? Promise.resolve(ok({ items: [otherDefect], total: 1 })) : oldList;
      if (url.includes('/applications?')) return Promise.resolve(ok({ items: [app, other], total: 2 }));
      return live(url, options);
    });
    function Navigator() {
      const navigate = useNavigate();
      return <><button onClick={() => navigate('?applicationId=APP-OTHER&record=DEF-OTHER')}>Change inventory scope</button><HthWorkspaces view="defects" /></>;
    }
    render(<MemoryRouter initialEntries={['/?record=DEF-401']}><WorkspaceProvider><Navigator /></WorkspaceProvider></MemoryRouter>);
    expect(await screen.findByText('Loading inventory…')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change inventory scope' }));
    expect(await screen.findByRole('heading', { name: /DEF-OTHER/ })).toBeInTheDocument();
    await act(async () => { resolveList(ok({ items: [defect], total: 1 })); resolveApp(ok(app)); });
    expect(screen.getByRole('heading', { name: /DEF-OTHER/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /DEF-401/ })).not.toBeInTheDocument();
  });
  it('reports a missing selected record and hides detail outside the active segment', async () => {
    const live = api();
    vi.stubGlobal('fetch', (url, options) => url.endsWith('/testing/defects/missing')
      ? Promise.resolve({ ok: false, status: 404, json: async () => ({ detail: 'Record not found' }) }) : live(url, options));
    const first = page('defects', '/hth/defects?record=missing');
    expect(await screen.findByRole('alert')).toHaveTextContent('Record not found');
    first.unmount();
    localStorage.setItem('eqip.workspace.v1', JSON.stringify({ segment: 'CenterWell' }));
    page('defects', '/hth/defects?record=DEF-401');
    expect(await screen.findByText(/outside the selected application or segment/)).toBeInTheDocument();
    expect(screen.queryByText(/Severity: Medium/)).not.toBeInTheDocument();
  });
  it('displays actual schedule and suite configuration', async () => {
    page('configurations');
    expect(await screen.findByText(/Claims weekly/)).toHaveTextContent('Weekly');
    expect(screen.getByText(/Masked/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Manage schedules' })).toHaveAttribute('href', '/hth/schedules');
  });
  it('persists and removes favorites per persona in browser storage', async () => {
    const user = userEvent.setup();
    const first = page('favorites');
    await user.click(await screen.findByRole('button', { name: 'Add favorite: Claims regression suite' }));
    expect(screen.getByRole('button', { name: 'Remove favorite: Claims regression suite' })).toHaveAttribute('aria-pressed', 'true');
    first.unmount();
    page('favorites');
    const remove = await screen.findByRole('button', { name: 'Remove favorite: Claims regression suite' });
    await user.click(remove);
    expect(screen.getByRole('button', { name: 'Add favorite: Claims regression suite' })).toHaveAttribute('aria-pressed', 'false');
    expect(JSON.parse(localStorage.getItem('eqip.hth.favorites.v1'))['Executive Leadership']).toEqual([]);
  });
  it('shows API failures and retries instead of displaying invented records', async () => {
    let offline = true;
    const live = api();
    vi.stubGlobal('fetch', (...args) => offline ? Promise.reject(new Error('offline')) : live(...args));
    const user = userEvent.setup();
    page('analytics');
    expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
    offline = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Analytics' })).toBeInTheDocument();
  });
  it('recovers malformed favorite JSON on write and validates stored IDs', async () => {
    const user = userEvent.setup();
    localStorage.setItem('eqip.hth.favorites.v1', '{broken');
    page('favorites');
    expect(await screen.findByRole('alert')).toHaveTextContent('Browser storage is unavailable');
    await user.click(screen.getByRole('button', { name: 'Add favorite: Claims regression suite' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('eqip.hth.favorites.v1'))['Executive Leadership']).toEqual([suite.id]);
  });
  it.each(['null', '[]', '{"Executive Leadership":"bad"}'])('treats invalid favorite shape %s as empty and repairs it', async (raw) => {
    const user = userEvent.setup();
    localStorage.setItem('eqip.hth.favorites.v1', raw);
    page('favorites');
    await user.click(await screen.findByRole('button', { name: 'Add favorite: Claims regression suite' }));
    expect(JSON.parse(localStorage.getItem('eqip.hth.favorites.v1'))['Executive Leadership']).toEqual([suite.id]);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('deduplicates valid string favorites and ignores invalid values', async () => {
    localStorage.setItem('eqip.hth.favorites.v1', JSON.stringify({ 'Executive Leadership': [suite.id, suite.id, 7, null] }));
    page('favorites');
    expect(await screen.findByRole('button', { name: 'Remove favorite: Claims regression suite' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/1 saved favorite IDs/)).toBeInTheDocument();
  });
  it('warns on unavailable storage and keeps a failed write only in memory', async () => {
    const user = userEvent.setup();
    const getter = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    page('favorites');
    expect(await screen.findByRole('alert')).toHaveTextContent('Browser storage is unavailable');
    await user.click(screen.getByRole('button', { name: 'Add favorite: Claims regression suite' }));
    expect(screen.getByRole('button', { name: 'Remove favorite: Claims regression suite' })).toHaveAttribute('aria-pressed', 'true');
    getter.mockRestore();
  });
  it('warns on write failure without overwriting persisted favorites', async () => {
    const user = userEvent.setup();
    page('favorites');
    const add = await screen.findByRole('button', { name: 'Add favorite: Claims regression suite' });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    await user.click(add);
    expect(screen.getByRole('alert')).toHaveTextContent('Browser storage is unavailable');
    expect(screen.getByRole('button', { name: 'Remove favorite: Claims regression suite' })).toBeInTheDocument();
    expect(localStorage.getItem('eqip.hth.favorites.v1')).toBeNull();
  });
  it('separates favorite state when switching personas', async () => {
    const user = userEvent.setup();
    function Switcher() {
      const { update } = useWorkspace();
      return <><button onClick={() => update({ persona: 'Read Only User' })}>Other persona</button><button onClick={() => update({ persona: 'Executive Leadership' })}>Executive persona</button><HthWorkspaces view="favorites" /></>;
    }
    render(<MemoryRouter><WorkspaceProvider><Switcher /></WorkspaceProvider></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Add favorite: Claims regression suite' }));
    await user.click(screen.getByRole('button', { name: 'Other persona' }));
    expect(screen.getByRole('button', { name: 'Add favorite: Claims regression suite' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add favorite: Claims regression suite' }));
    await user.click(screen.getByRole('button', { name: 'Executive persona' }));
    expect(screen.getByRole('button', { name: 'Remove favorite: Claims regression suite' })).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('eqip.hth.favorites.v1'))).toEqual({ 'Executive Leadership': [suite.id], 'Read Only User': [suite.id] });
  });
  it.each([['triage', '/quality/releases?', 'Release error'], ['assignments', '/profiles/', 'Profile error']])('retries extra-data failure in %s', async (view, path, message) => {
    const user = userEvent.setup();
    let failed = true;
    const live = api();
    vi.stubGlobal('fetch', (url, options) => url.includes(path) && failed
      ? Promise.resolve({ ok: false, status: 503, json: async () => ({ detail: message }) }) : live(url, options));
    page(view);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    failed = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: view === 'triage' ? 'Triage' : 'My Assignments' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('ignores a stale profile response after persona changes', async () => {
    const user = userEvent.setup();
    let resolveOld;
    const old = new Promise((resolve) => { resolveOld = resolve; });
    const live = api();
    vi.stubGlobal('fetch', (url, options) => url.includes('/profiles/Executive') ? old : url.includes('/profiles/') ? Promise.resolve(ok({ name: 'Other owner' })) : live(url, options));
    function Switcher() {
      const { update } = useWorkspace();
      return <><button onClick={() => update({ persona: 'Read Only User' })}>Switch persona</button><HthWorkspaces view="assignments" /></>;
    }
    render(<MemoryRouter><WorkspaceProvider><Switcher /></WorkspaceProvider></MemoryRouter>);
    await user.click(screen.getByRole('button', { name: 'Switch persona' }));
    expect(await screen.findByText(/Exact owner-name match for Other owner/)).toBeInTheDocument();
    await act(async () => resolveOld(ok({ name: 'Maya Patel' })));
    expect(screen.getByText(/Exact owner-name match for Other owner/)).toBeInTheDocument();
    expect(screen.queryByText(/Claims case/)).not.toBeInTheDocument();
  });
  it('offers a useful guide without loading the API or suggesting a real support channel', () => {
    const fetcher = api();
    vi.stubGlobal('fetch', fetcher);
    page('docs');
    expect(screen.getByText(/not a support channel/)).toBeInTheDocument();
    expect(screen.queryByText('Loading HTH records…')).not.toBeInTheDocument();
    expect(fetcher).not.toHaveBeenCalled();
  });
});
