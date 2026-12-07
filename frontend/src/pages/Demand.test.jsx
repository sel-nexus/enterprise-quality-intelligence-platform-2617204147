import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import Demand from './Demand';

const item = { id: 'DEM-1', initiative: 'Claims modernization', portfolio: 'Insurance', segment: 'Insurance', applicationId: 'APP-1', application: 'Claims Hub', requestType: 'Integration Request', requestor: 'Dana', status: 'New', approvalStatus: 'Pending', estimatedFte: 3, committedFte: 0, goLiveDate: '2026-04-01', risk: 'Low' };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
function renderPage(path = '/demand/approvals') {
  return render(<MemoryRouter initialEntries={[path]}><WorkspaceProvider><Routes><Route path="/demand/:view/:section" element={<Demand />} /><Route path="/demand/:view" element={<Demand />} /></Routes></WorkspaceProvider></MemoryRouter>);
}
beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('demand approvals', () => {
  it('allows selecting an application by its exact label in intake', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      const items = url.includes('/applications?') ? [{ id: 'APP-1', name: 'Claims Hub' }] : [];
      return ok({ items, total: items.length });
    }));
    renderPage('/demand/intake');
    const application = await screen.findByLabelText('Application', { exact: true });
    expect(application).toHaveAttribute('aria-label', 'Application');
    await user.selectOptions(application, 'APP-1');
    expect(application).toHaveValue('APP-1');
  });

  it('approves a demand and displays the reloaded decision', async () => {
    const user = userEvent.setup();
    let current = { ...item };
    const fetchMock = vi.fn(async (url, options = {}) => {
      if (options.method === 'POST') {
        const body = JSON.parse(options.body);
        current = { ...current, approvalStatus: body.decision, committedFte: body.committedFte };
        return ok(current);
      }
      const items = url.includes('/capacity?') ? [] : url.includes('/applications?') ? [{ id: 'APP-1', name: 'Claims Hub' }] : [current];
      return ok({ items, total: items.length });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    expect(await screen.findByText('Claims modernization')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Decision reason'), 'Capacity confirmed');
    await user.clear(screen.getByLabelText('Committed FTE'));
    await user.type(screen.getByLabelText('Committed FTE'), '2');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByText('Decision for DEM-1 saved to MongoDB.')).toBeInTheDocument();
    expect(await screen.findByText('Approved')).toBeInTheDocument();
    expect(screen.getByText('3 / 2')).toBeInTheDocument();
    const request = fetchMock.mock.calls.find(([url]) => url.endsWith('/DEM-1/approval'));
    expect(JSON.parse(request[1].body)).toMatchObject({ decision: 'Approved', reason: 'Capacity confirmed', committedFte: 2 });
  });

  it('requires a reason before submitting and shows no false success', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (url) => {
      const items = url.includes('/capacity?') || url.includes('/applications?') ? [] : [item];
      return ok({ items, total: items.length });
    });
    vi.stubGlobal('fetch', fetchMock);
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a decision reason of at least 3 characters.');
    expect(screen.queryByText(/Decision for DEM-1 saved/)).not.toBeInTheDocument();
    expect(fetchMock.mock.calls.some(([, options]) => options.method === 'POST')).toBe(false);
  });

  it('shows a failure then recovers via Retry', async () => {
    const user = userEvent.setup();
    let offline = true;
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (offline) throw new Error('offline');
      const items = url.includes('/capacity?') || url.includes('/applications?') ? [] : [item];
      return ok({ items, total: items.length });
    }));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
    offline = false;
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Claims modernization')).toBeInTheDocument();
  });
});
