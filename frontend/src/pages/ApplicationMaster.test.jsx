import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import ApplicationMaster from './ApplicationMaster';

const record = { id: 'DEP-01', kind: 'dependencies', applicationId: 'APP-101', application: 'Claims Hub', segment: 'Insurance', name: 'Delivery dependency', category: 'Upstream application', description: 'Fictional dependency', targetApplicationId: 'APP-102', targetApplication: 'Care Connect' };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
function renderPage(view, path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><WorkspaceProvider><ApplicationMaster view={view} /></WorkspaceProvider></MemoryRouter>);
}
beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('application master context', () => {
  it('renders a linked dependency and sends selected application and search to the server', async () => {
    const user = userEvent.setup();
    const fetcher = vi.fn(async (url) => ok({ items: url.includes('search=absent') ? [] : [record], total: url.includes('search=absent') ? 0 : 1 }));
    vi.stubGlobal('fetch', fetcher);
    renderPage('dependencies', '/?application=APP-101');
    expect(await screen.findByText('Delivery dependency')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Claims Hub' })).toHaveAttribute('href', '/applications/APP-101');
    expect(screen.getByRole('link', { name: 'Care Connect' })).toHaveAttribute('href', '/applications/APP-102');
    expect(fetcher.mock.calls[0][0]).toContain('applicationId=APP-101');
    await user.type(screen.getByLabelText('Search catalog records'), 'absent');
    await waitFor(() => expect(fetcher.mock.calls.some(([url]) => url.includes('search=absent'))).toBe(true));
    expect(await screen.findByText('No catalog records match these filters.')).toBeInTheDocument();
  });

  it.each([
    ['apis', { ...record, kind: 'apis', name: 'Claims intake API', category: 'API', targetApplicationId: null }],
    ['ownership', { ...record, kind: 'ownership', name: 'Nora Flores', category: 'Technology Owner', email: 'nora.flores@example.com', targetApplicationId: null }],
  ])('renders real response data in %s', async (view, item) => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({ items: [item], total: 1 })));
    renderPage(view);
    expect(await screen.findByText(item.name)).toBeInTheDocument();
    expect(screen.getByText(item.name).closest('tr')).toHaveTextContent(item.category);
    if (item.email) expect(screen.getByText(/nora.flores@example.com/)).toBeInTheDocument();
  });

  it('reports a service failure and retries', async () => {
    const user = userEvent.setup();
    let fail = true;
    vi.stubGlobal('fetch', vi.fn(async () => fail ? { ok: false, status: 503, json: async () => ({ detail: 'Database unavailable' }) } : ok({ items: [record], total: 1 })));
    renderPage('dependencies');
    expect(await screen.findByRole('alert')).toHaveTextContent('Database unavailable');
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Delivery dependency')).toBeInTheDocument();
  });

  it('retains the existing technology inventory view', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ok({ items: [{ id: 'APP-1', name: 'Claims Hub', owner: 'Dana', segment: 'Insurance', capability: 'Claims', technology: 'Java' }], total: 1 })));
    renderPage('technologies');
    expect(await screen.findByText('Java')).toBeInTheDocument();
    expect(screen.getByText(/Technology stacks are free-text/)).toBeInTheDocument();
  });
});
