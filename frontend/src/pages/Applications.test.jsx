import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import Applications from './Applications';

const record = { id: 'APP-1', name: 'Claims Hub', owner: 'Dana', segment: 'Insurance', capability: 'Claims', technology: 'Java', lifecycle: 'Production', criticality: 'High', score: 62, environment: 'QA', updated: '2026-01-01' };
const overview = { total_applications: 1, high_criticality: 1, in_production: 1, below_quality_70: 1 };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

function renderPage(path = '/applications') {
  return render(<MemoryRouter initialEntries={[path]}><WorkspaceProvider><Routes><Route path="/applications" element={<Applications />} /><Route path="/applications/:appId" element={<Applications />} /></Routes></WorkspaceProvider></MemoryRouter>);
}

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('application inventory', () => {
  it('renders fetched inventory and filters it to an empty result and back', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url) => ok(url.endsWith('/overview') ? overview : { items: [record], total: 1 })));
    renderPage();
    expect(await screen.findByRole('link', { name: 'Claims Hub' })).toHaveAttribute('href', '/applications/APP-1');
    await user.type(screen.getByLabelText('Search applications, owners, technologies'), 'missing');
    expect(screen.getByText('No applications match these filters.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('Search applications, owners, technologies'));
    await user.selectOptions(screen.getByLabelText('Quality Score'), 'Below 70');
    expect(screen.getByRole('link', { name: 'Claims Hub' })).toBeInTheDocument();
  });

  it('shows a failed create without discarding entered values', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => options.method === 'POST'
      ? { ok: false, status: 422, json: async () => ({ detail: 'Name already exists' }) }
      : ok(url.endsWith('/overview') ? overview : { items: [record], total: 1 })));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Add application' }));
    expect(screen.getByRole('combobox', { name: 'Capability filter' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Business capability' })).toBeInTheDocument();
    await user.type(screen.getByLabelText('Application name'), 'Claims Hub');
    await user.type(screen.getByLabelText('Owner'), 'Dana');
    await user.type(screen.getByLabelText('Business capability'), 'Claims');
    await user.click(screen.getByRole('button', { name: 'Save application' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Name already exists');
    expect(screen.getByLabelText('Application name')).toHaveValue('Claims Hub');
    expect(screen.queryByText('Application saved to the demonstration database.')).not.toBeInTheDocument();
  });

  it('links an application detail to its filtered environment inventory', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => url.endsWith('/applications/APP-1')
      ? ok(record) : ok({ items: [], total: 0 })));
    renderPage('/applications/APP-1');
    expect(await screen.findByRole('link', { name: 'View linked environments' })).toHaveAttribute('href', '/environments?applicationId=APP-1');
    expect(screen.getByText('QA (unlinked sample label)')).toBeInTheDocument();
  });

  it('offers a return link for a missing application', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => url.includes('/applications/missing')
      ? { ok: false, status: 404, json: async () => ({ detail: 'Not found' }) }
      : ok({ items: [], total: 0 })));
    renderPage('/applications/missing');
    expect(await screen.findByRole('alert')).toHaveTextContent('Application not found.');
    expect(screen.getByRole('link', { name: 'Return to applications' })).toHaveAttribute('href', '/applications');
  });
});
