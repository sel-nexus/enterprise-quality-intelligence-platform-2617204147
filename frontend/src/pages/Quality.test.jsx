import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import Quality from './Quality';
import App from '../App';

const release = { id: 'REL-1', name: 'Claims release', applicationId: 'APP-1', application: 'Claims Hub', segment: 'Insurance', recommendation: 'Ready with Risk', gates: [{ id: 'GATE-01', name: 'Test evidence', status: 'Pass', evidence: 'Sample' }], stories: [], features: [], defects: [], testCases: [], evidence: [], history: [], postDeployment: {} };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
function renderPage() {
  return render(<MemoryRouter initialEntries={['/releases/REL-1']}><WorkspaceProvider><Routes><Route path="/releases/:releaseId" element={<Quality view="release" />} /></Routes></WorkspaceProvider></MemoryRouter>);
}
beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('quality list pagination', () => {
  it('opens a release from the listing and fetches its detail', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url) => {
      const path = new URL(url, 'http://test').pathname;
      if (path === '/api/v1/quality/releases') return ok({ items: [release], total: 1, offset: 0 });
      if (path === '/api/v1/quality/releases/REL-1') return ok(release);
      if (path === '/api/v1/quality/releases/REL-1/suites') return ok({ items: [], total: 0 });
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal('fetch', fetchMock);
    window.history.pushState({}, '', '/hth/releases');
    render(<App />);

    await user.click(await screen.findByRole('link', { name: 'Claims release', exact: true }));
    expect(await screen.findByRole('heading', { name: 'Claims release' })).toBeVisible();
    expect(window.location.pathname).toBe('/releases/REL-1');
    expect(fetchMock.mock.calls.some(([url, options]) => new URL(url, 'http://test').pathname === '/api/v1/quality/releases/REL-1' && (!options.method || options.method === 'GET'))).toBe(true);
    expect(await screen.findByText('No linked test suites.')).toBeVisible();
    await user.click(screen.getByRole('link', { name: '← Release readiness' }));
    expect(await screen.findByRole('link', { name: 'Claims release', exact: true })).toBeVisible();
    expect(window.location.pathname).toBe('/hth/releases');
  });

  it('navigates later releases and returns to the first page', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const offset = new URL(url, 'http://test').searchParams.get('offset');
      const items = offset === '100' ? [release] : [{ ...release, id: 'REL-0', name: 'Earlier release' }];
      return ok({ items, total: 101, offset: Number(offset) });
    }));
    render(<MemoryRouter initialEntries={['/hth/releases']}><WorkspaceProvider><Quality view="releases" /></WorkspaceProvider></MemoryRouter>);
    expect(await screen.findByRole('link', { name: 'Earlier release' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Next records' }));
    expect(await screen.findByRole('link', { name: 'Claims release' })).toHaveAttribute('href', '/releases/REL-1');
    expect(screen.getByRole('button', { name: 'Next records' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous records' }));
    expect(await screen.findByRole('link', { name: 'Earlier release' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Previous records' })).toBeDisabled();
  });

  it('shows a lookup failure on a later page and retries it', async () => {
    const user = userEvent.setup();
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const offset = new URL(url, 'http://test').searchParams.get('offset');
      if (offset === '100' && fail) return { ok: false, status: 503, json: async () => ({ detail: 'Unavailable' }) };
      const items = offset === '100' ? [{ id: 'PROC-1', name: 'Claims review', segment: 'Insurance', status: 'Open', owner: 'Dana' }] : [];
      return ok({ items, total: 101, offset: Number(offset) });
    }));
    render(<MemoryRouter initialEntries={['/governance']}><WorkspaceProvider><Quality view="governance" /></WorkspaceProvider></MemoryRouter>);
    await user.click(await screen.findByRole('button', { name: 'Next records' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unavailable');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Claims review' })).toHaveAttribute('href', '/governance/PROC-1');
  });
});

describe('release quality', () => {
  it('renders legacy and newly linked suites from the release API with pagination', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (!url.includes('/suites?')) return ok(release);
      const offset = new URL(url, 'http://test').searchParams.get('offset');
      return ok(offset === '0'
        ? { items: [{ id: 'SUITE-OLD', name: 'Legacy suite' }, { id: 'SUITE-NEW', name: 'New suite' }], total: 101 }
        : { items: [{ id: 'SUITE-LATER', name: 'Later suite' }], total: 101 });
    }));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Legacy suite · SUITE-OLD' })).toHaveAttribute('href', '/test-suites/SUITE-OLD');
    expect(screen.getByRole('link', { name: 'New suite · SUITE-NEW' })).toHaveAttribute('href', '/test-suites/SUITE-NEW');
    await user.click(screen.getByRole('button', { name: 'Next suites' }));
    expect(await screen.findByRole('link', { name: 'Later suite · SUITE-LATER' })).toBeInTheDocument();
  });

  it('shows loading and empty states independently of release detail', async () => {
    let resolveSuites;
    const pending = new Promise((resolve) => { resolveSuites = resolve; });
    vi.stubGlobal('fetch', vi.fn((url) => url.includes('/suites?') ? pending : Promise.resolve(ok(release))));
    renderPage();
    expect(await screen.findByText('Loading linked suites…')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Claims release' })).toBeInTheDocument();
    resolveSuites(ok({ items: [], total: 0 }));
    expect(await screen.findByText('No linked test suites.')).toBeInTheDocument();
  });

  it('shows a suite lookup failure and retries without hiding the release', async () => {
    const user = userEvent.setup();
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (!url.includes('/suites?')) return ok(release);
      if (fail) return { ok: false, status: 503, json: async () => ({ detail: 'Unavailable' }) };
      return ok({ items: [], total: 0 });
    }));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('Unable to load linked suites: Unavailable');
    expect(screen.getByRole('heading', { name: 'Claims release' })).toBeInTheDocument();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Retry suites' }));
    expect(await screen.findByText('No linked test suites.')).toBeInTheDocument();
  });

  it('saves a review and displays the returned audit history', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') return ok({ ...release, history: [{ type: 'Review', ...JSON.parse(options.body), at: 'today' }] });
      if (url.includes('/suites?')) return ok({ items: [], total: 0 });
      return ok(release);
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Claims release' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: /Test evidence/ })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Decision'), 'Changes Requested');
    await user.type(screen.getByLabelText('Decision reason'), 'Evidence incomplete');
    await user.click(screen.getByRole('button', { name: 'Save review' }));
    expect(await screen.findByText(/Review · Changes Requested · Executive Leadership · Evidence incomplete/)).toBeInTheDocument();
    expect(screen.getByText(/Decision saved to MongoDB/)).toBeInTheDocument();
    const request = fetchMock.mock.calls.find(([url]) => url.endsWith('/REL-1/review'));
    expect(JSON.parse(request[1].body)).toMatchObject({ decision: 'Changes Requested', reason: 'Evidence incomplete' });
  });

  it('shows a rejected waiver and retains the reason', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => options.method === 'POST'
      ? { ok: false, status: 409, json: async () => ({ detail: 'Gate cannot be waived' }) } : ok(url.includes('/suites?') ? { items: [], total: 0 } : release)));
    renderPage();
    await user.type(await screen.findByLabelText('Decision reason'), 'Reviewed the risk');
    await user.click(screen.getByRole('button', { name: 'Save waiver' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Gate cannot be waived');
    expect(screen.getByLabelText('Decision reason')).toHaveValue('Reviewed the risk');
    expect(screen.getByText('No decisions recorded.')).toBeInTheDocument();
  });

  it('disables review and waiver controls for the view-only persona', async () => {
    localStorage.setItem('eqip.workspace.v1', JSON.stringify({ persona: 'Read Only User' }));
    const fetchMock = vi.fn(async (url) => ok(url.includes('/suites?') ? { items: [], total: 0 } : release));
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    expect(await screen.findByRole('button', { name: 'Save review' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save waiver' })).toBeDisabled();
    expect(screen.getByText('This persona has view-only controls.')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, options]) => options.method === 'POST')).toBe(false);
  });
});
