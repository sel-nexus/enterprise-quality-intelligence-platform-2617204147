/** Exercise the overview through accessible user interactions. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from '../App';
import { metrics } from '../data/fixtures';

beforeEach(() => { localStorage.clear(); window.history.replaceState({}, '', '/'); vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ total_applications: 5, high_criticality: 2, in_production: 4, below_quality_70: 1 }) }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('overview experience', () => {
  it('displays every executive indicator and filters linked examples without recalculating metrics', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByLabelText('Segment', { exact: true })).toHaveAttribute('aria-label', 'Segment');
    expect(screen.getByLabelText('Application', { exact: true })).toHaveAttribute('aria-label', 'Application');
    expect(screen.getByLabelText('Environment', { exact: true })).toHaveAttribute('aria-label', 'Environment');
    for (const metric of metrics) expect(screen.getAllByText(metric.label).length).toBeGreaterThan(0);
    await user.selectOptions(screen.getByLabelText('Risk Level'), 'High');
    expect(screen.getByText('Maya Patel')).toBeInTheDocument();
    expect(screen.getByText('Avery Brooks')).toBeInTheDocument();
    expect(screen.queryByText('Jordan Lee')).not.toBeInTheDocument();
    expect(screen.getByText(/enterprise snapshot values are fixed/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Environment'), 'QA');
    expect(screen.getByText(/No segments match/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Risk Level'), 'All');
    expect(screen.getByText('Jordan Lee')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Date Range'), '7');
    expect(screen.getByText(/No segments match/)).toBeInTheDocument();
  });
  it('supports fixture-backed detail, URL filters, search and closing details', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Application'), 'Member Enrollment');
    expect(window.location.search).toContain('application=Member');
    expect(screen.queryByText('Maya Patel')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'View Growth segment details' }));
    const detail = screen.getByRole('heading', { name: 'Growth segment details' }).closest('section');
    expect(within(detail).getByText('Enrollment 5.1')).toBeInTheDocument();
    expect(within(detail).getByText('Enrollment smoke suite')).toBeInTheDocument();
    expect(within(detail).getByText('Smoke checks blocked')).toBeInTheDocument();
    expect(within(detail).getByText('Approval outstanding')).toBeInTheDocument();
    expect(within(detail).getByText(/78 → 76 → 73/)).toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: 'Close details' }));
    expect(screen.queryByRole('heading', { name: 'Growth segment details' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Search segments or owners'), 'nobody');
    expect(screen.getByText(/No segments match/)).toBeInTheDocument();
  });
  it('switches persona landing and focus, restricts saving and persists preferences', async () => {
    const user = userEvent.setup();
    const view = render(<App />);
    await user.click(screen.getAllByRole('button', { name: 'Save action' })[0]);
    await user.selectOptions(screen.getByLabelText('Demo persona'), 'Quality Engineer');
    expect(window.location.pathname).toBe('/overview/testing');
    expect(screen.getByRole('heading', { name: 'Testing and delivery snapshot' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Demo persona'), 'Read Only User');
    expect(window.location.pathname).toBe('/overview/read-only');
    expect(screen.getByRole('button', { name: 'Remove saved action' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Segment'), 'Growth');
    view.unmount();
    render(<App />);
    expect(screen.getByLabelText('Demo persona')).toHaveValue('Read Only User');
    expect(screen.getByLabelText('Segment')).toHaveValue('Growth');
    expect(screen.getByRole('button', { name: 'Remove saved action' })).toBeDisabled();
    expect(screen.queryByText('Maya Patel')).not.toBeInTheDocument();
  });
  it('shows implemented inventory navigation and refreshes the database indicator', async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(await screen.findByText('Stored applications')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Application Master' }));
    expect(screen.getByRole('link', { name: 'Applications' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refresh data' }));
    expect(screen.getByText(/Refreshing the database inventory count/)).toBeInTheDocument();
  });
  it('renders the requested overview on a deep link and rejects an unknown view', () => {
    window.history.replaceState({}, '', '/overview/release?risk=High');
    const view = render(<App />);
    expect(screen.getByRole('heading', { name: 'Release readiness snapshot' })).toBeInTheDocument();
    expect(screen.getByLabelText('Risk Level')).toHaveValue('High');
    view.unmount();
    window.history.replaceState({}, '', '/overview/not-a-view');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Workspace unavailable' })).toBeInTheDocument();
  });
});

describe('testing API screens', () => {
  it('loads testing records and saves a schedule through HTTP', async () => {
    const user = userEvent.setup();
    let schedules = [];
    const app = { id: 'APP-101', name: 'Claims Hub', segment: 'Insurance' };
    const suite = { id: 'SUITE-201', name: 'Claims suite', applicationId: app.id };
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        schedules = [{ id: 'SCH-new', ...JSON.parse(options.body), status: 'Active' }];
        return { ok: true, status: 201, json: async () => schedules[0] };
      }
      const items = url.includes('applications?') ? [app] : url.includes('test-suites?') ? [suite] : url.includes('schedules?') ? schedules : [];
      return { ok: true, status: 200, json: async () => ({ items, total: items.length }) };
    }));
    window.history.replaceState({}, '', '/hth/schedules');
    render(<App />);
    await user.type(await screen.findByLabelText('Schedule name'), 'Weekly checks');
    await user.selectOptions(screen.getByLabelText('Application', { exact: true }), 'APP-101');
    await user.selectOptions(screen.getByLabelText('Test suite'), 'SUITE-201');
    await user.click(screen.getByRole('button', { name: 'Create schedule' }));
    expect(await screen.findByText('Weekly checks')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url, options]) => url.endsWith('/testing/schedules') && options.method === 'POST')).toBe(true);
  });

  it('shows testing API errors rather than local fixtures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    window.history.replaceState({}, '', '/hth/tests');
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
    expect(screen.queryByText('Claims core journey')).not.toBeInTheDocument();
  });
});

describe('application inventory API', () => {
  it('renders fetched records and persists create and edit requests', async () => {
    const user = userEvent.setup();
    let record = { id: 'APP-test', name: 'Benefits Gateway', owner: 'Dana Fox', segment: 'Insurance', capability: 'Benefits', technology: 'Java', lifecycle: 'UAT', criticality: 'Medium', score: 0, environment: 'Not mapped', release: 'Not linked', governance: 'Not reviewed', updated: '2025-05-12', description: 'Fictional record' };
    let exists = false;
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
      if (url.endsWith('/overview')) return { ok: true, json: async () => ({ total_applications: exists ? 1 : 0, high_criticality: 0, in_production: 0, below_quality_70: 0 }) };
      if (options.method === 'POST') { exists = true; record = { ...record, ...JSON.parse(options.body) }; return { ok: true, json: async () => record }; }
      if (options.method === 'PATCH') { record = { ...record, ...JSON.parse(options.body) }; return { ok: true, json: async () => record }; }
      if (url.includes('?')) return { ok: true, json: async () => ({ items: exists ? [record] : [], total: exists ? 1 : 0 }) };
      return { ok: true, json: async () => record };
    }));
    window.history.replaceState({}, '', '/applications');
    render(<App />);
    await user.click(await screen.findByRole('button', { name: 'Add application' }));
    await user.type(screen.getByLabelText('Application name'), 'Benefits Gateway');
    await user.type(screen.getByLabelText('Owner'), 'Dana Fox');
    await user.type(screen.getByLabelText('Business capability'), 'Benefits');
    await user.type(screen.getByLabelText('Technology stack'), 'Java');
    await user.click(screen.getByRole('button', { name: 'Save application' }));
    await user.click(await screen.findByRole('link', { name: 'Benefits Gateway' }));
    await user.click(await screen.findByRole('button', { name: 'Edit application' }));
    await user.clear(screen.getByLabelText('Owner'));
    await user.type(screen.getByLabelText('Owner'), 'Robin Fox');
    await user.click(screen.getByRole('button', { name: 'Save application' }));
    expect(await screen.findByText('Robin Fox')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, options]) => options.method === 'PATCH')).toBe(true);
  });

  it('shows an API failure instead of local inventory records', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    window.history.replaceState({}, '', '/applications');
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Application service unavailable');
    expect(screen.queryByText('Claims Hub')).not.toBeInTheDocument();
  });
});

describe('quality API screens', () => {
  it('loads a release and persists a review from the form', async () => {
    const user = userEvent.setup();
    let record = {
      id: 'REL-301', name: 'Claims 24.4', applicationId: 'APP-101', application: 'Claims Hub', segment: 'Insurance',
      recommendation: 'Ready with Risk', gates: [{ id: 'GATE-01', name: 'Test Planning Complete', status: 'Pass', evidence: 'Sample' }],
      stories: [], features: [], defects: [], testCases: [], evidence: [], history: [], postDeployment: {},
    };
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
      if (url.includes('/suites?')) return { ok: true, status: 200, json: async () => ({ items: [], total: 0 }) };
      if (options.method === 'POST') {
        const payload = JSON.parse(options.body);
        record = { ...record, reviewStatus: payload.decision, history: [{ type: 'Review', ...payload, at: 'today' }] };
      }
      return { ok: true, status: 200, json: async () => record };
    }));
    window.history.replaceState({}, '', '/releases/REL-301');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Claims 24.4' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /Test Planning Complete/ })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Decision reason'), 'Reviewed evidence');
    await user.click(screen.getByRole('button', { name: 'Save review' }));
    expect(await screen.findByText(/Reviewed evidence/)).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url, options]) => url.endsWith('/REL-301/review') && options.method === 'POST')).toBe(true);
  });

  it('shows an error instead of fabricating a release on failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    window.history.replaceState({}, '', '/hth/releases');
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
  });
});

describe('platform API screens', () => {
  it('loads an agent, records a mock decision, and displays its audit', async () => {
    const user = userEvent.setup();
    let reviews = [{ id: 'REV-01', finding: 'Evidence requires review', applicationId: 'APP-101', status: 'Pending', confidence: 0.72, history: [] }];
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        reviews = [{ ...reviews[0], status: 'Approved', history: [{ ...JSON.parse(options.body), at: 'today' }] }];
        return { ok: true, status: 200, json: async () => reviews[0] };
      }
      const items = url.includes('/agents?') ? [{ id: 'AGENT-01', name: 'Planning & Design Agent', purpose: 'Sample planning', status: 'Idle', executionsToday: 3, accuracy: 90, version: '1', prompt: 'Sample', applicationId: 'APP-101' }] : url.includes('/reviews?') ? reviews : [];
      return { ok: true, status: 200, json: async () => ({ items, total: items.length }) };
    }));
    window.history.replaceState({}, '', '/ai-agents');
    render(<App />);
    expect(await screen.findByText(/Planning & Design Agent/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Decision reason'), 'Reviewed evidence');
    await user.click(screen.getByRole('button', { name: 'Approved' }));
    expect(await screen.findByText(/Reviewed evidence/)).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url, options]) => url.endsWith('/reviews/REV-01/decision') && options.method === 'POST')).toBe(true);
  });
  it('disables mock decisions for read-only users and shows errors when offline', async () => {
    localStorage.setItem('eqip.workspace.v1', JSON.stringify({ persona: 'Read Only User' }));
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const items = url.includes('/reviews?') ? [{ id: 'REV-01', finding: 'Review example', applicationId: 'APP-101', status: 'Pending', confidence: 0.7, history: [] }] : [];
      return { ok: true, status: 200, json: async () => ({ items, total: items.length }) };
    }));
    window.history.replaceState({}, '', '/ai-agents');
    const rendered = render(<App />);
    expect(await screen.findByRole('button', { name: 'Approved' })).toBeDisabled();
    expect(screen.getByText(/UI-only, not authentication or authorization/)).toBeInTheDocument();
    rendered.unmount();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

describe('demand API screens', () => {
  it('submits an intake and shows the persisted response', async () => {
    const user = userEvent.setup();
    let records = [];
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        const record = { id: 'DEM-test', ...JSON.parse(options.body), application: 'Claims Hub', status: 'New', approvalStatus: 'Pending', committedFte: 0 };
        records = [record];
        return { ok: true, status: 201, json: async () => record };
      }
      const items = url.includes('applications?') ? [{ id: 'APP-101', name: 'Claims Hub' }] : url.includes('/capacity?') ? [] : records;
      return { ok: true, status: 200, json: async () => ({ items, total: items.length }) };
    }));
    window.history.replaceState({}, '', '/demand/intake');
    render(<App />);
    await user.type(await screen.findByLabelText('Initiative name'), 'Demo intake');
    await user.type(screen.getByLabelText('Requestor'), 'Dana');
    await user.selectOptions(screen.getByLabelText('Application', { exact: true }), 'APP-101');
    await user.type(screen.getByLabelText('Requested date'), '2026-01-01');
    await user.type(screen.getByLabelText('Target go-live date'), '2026-03-01');
    await user.click(screen.getByRole('button', { name: 'Submit intake' }));
    expect(await screen.findByText('Intake DEM-test saved to MongoDB.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([url, options]) => url.endsWith('/api/v1/demand') && options.method === 'POST')).toBe(true);
  });

  it('displays network errors rather than fictional local demand', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    window.history.replaceState({}, '', '/demand');
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });

  it('disables approval actions for a read-only persona', async () => {
    localStorage.setItem('eqip.workspace.v1', JSON.stringify({ persona: 'Read Only User' }));
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const items = url.includes('applications?') || url.includes('/capacity?') ? [] : [{ id: 'DEM-1', initiative: 'Example', portfolio: 'Insurance', segment: 'Insurance', applicationId: 'APP-101', application: 'Claims Hub', requestType: 'Integration Request', requestor: 'Dana', status: 'New', approvalStatus: 'Pending', estimatedFte: 1, committedFte: 0, goLiveDate: '2026-03-01', risk: 'Low' }];
      return { ok: true, status: 200, json: async () => ({ items, total: items.length }) };
    }));
    window.history.replaceState({}, '', '/demand/approvals');
    render(<App />);
    expect(await screen.findByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByText(/UI-only, not authentication/)).toBeInTheDocument();
  });
});
