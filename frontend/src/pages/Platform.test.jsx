import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import Platform from './Platform';

const agent = { id: 'AG-1', name: 'Planning Agent', purpose: 'Plan tests', status: 'Active', executionsToday: 3, accuracy: 90, version: '1', prompt: 'Sample', applicationId: 'APP-1' };
const review = { id: 'REV-1', finding: 'Evidence needs review', applicationId: 'APP-1', status: 'Pending', confidence: 0.7, history: [] };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
function renderPage() {
  return render(<MemoryRouter initialEntries={['/ai-agents']}><WorkspaceProvider><Platform view="agents" /></WorkspaceProvider></MemoryRouter>);
}
beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('platform workforce review', () => {
  it('filters the catalog and saves a human decision with visible history', async () => {
    const user = userEvent.setup();
    let current = { ...review };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        current = { ...current, status: body.decision, history: [{ ...body, at: 'today' }] };
        return ok(current);
      }
      const items = url.includes('/agents?') ? [agent] : url.includes('/reviews?') ? [current] : [];
      return ok({ items, total: items.length });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    expect(await screen.findByText(/Planning Agent · Active/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Search agents'), 'missing');
    expect(screen.queryByText(/Planning Agent · Active/)).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Search agents'));
    expect(screen.getByText(/Planning Agent · Active/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Decision reason'), 'Evidence checked');
    await user.click(screen.getByRole('button', { name: 'Approved' }));
    expect(await screen.findByText(/Approved · Executive Leadership · Evidence checked · today/)).toBeInTheDocument();
    expect(screen.getByText('Review REV-1 saved to MongoDB.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Approved' })).not.toBeInTheDocument();
    const request = fetchMock.mock.calls.find(([url]) => url.endsWith('/reviews/REV-1/decision'));
    expect(JSON.parse(request[1].body)).toMatchObject({ decision: 'Approved', reason: 'Evidence checked' });
  });

  it('rejects a short reason without sending a decision', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url) => {
      const items = url.includes('/reviews?') ? [review] : [];
      return ok({ items, total: items.length });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Rejected' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a decision reason of at least 3 characters.');
    expect(screen.getByText('Evidence needs review')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, options]) => options.method === 'POST')).toBe(false);
  });

  it('shows a failed decision instead of recording an audit entry', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') return { ok: false, status: 409, json: async () => ({ detail: 'Review already decided' }) };
      const items = url.includes('/reviews?') ? [review] : [];
      return ok({ items, total: items.length });
    }));
    renderPage();
    await user.type(await screen.findByLabelText('Decision reason'), 'Checked evidence');
    await user.click(screen.getByRole('button', { name: 'Approved' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Review already decided');
    expect(screen.getByLabelText('Decision reason')).toHaveValue('Checked evidence');
    expect(screen.getByRole('button', { name: 'Approved' })).toBeEnabled();
    expect(screen.queryByText('Review REV-1 saved to MongoDB.')).not.toBeInTheDocument();
  });
});
