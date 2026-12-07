import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import ExecutionResults from './ExecutionResults';

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const failed = { id: 'RES-1', history: 'Simulated run', report: 'Report 1', status: 'FAILED', analysis: 'Root-caused', testKey: 'TC-1', summary: 'Access check', errorDescription: 'Role rejected', evidence: [{ type: 'Log', reference: 'LOG-1', description: 'Fictional log metadata' }] };
const passed = { ...failed, id: 'RES-2', status: 'PASSED', analysis: 'Not Started', testKey: 'TC-2', summary: 'Journey', errorDescription: '' };
const builds = { items: [{ id: 'B1', build: '#1', date: '2025-05-12', available: false }], total: 1 };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('execution results', () => {
  it('shows stored metadata and applies status, analysis, and search filters', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.includes('/builds?')) return ok(builds);
      const params = new URL(url, 'http://test').searchParams;
      const items = [failed, passed].filter((item) => (!params.get('status') || item.status === params.get('status')) && (!params.get('analysis') || item.analysis === params.get('analysis')) && (!params.get('search') || item.summary.toLowerCase().includes(params.get('search').toLowerCase())));
      return ok({ items, total: items.length, counts: { PASSED: 1, FAILED: 1 } });
    }));
    render(<MemoryRouter><ExecutionResults executionId="EX-1" /></MemoryRouter>);
    expect(await screen.findByText('Role rejected')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /TC-1/ })).toHaveTextContent('Fictional log metadata');
    expect(within(screen.getByLabelText('Build history chart')).getByText(/Hidden/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Result status'), 'FAILED');
    expect(await screen.findByText('Role rejected')).toBeInTheDocument();
    expect(screen.queryByText('Journey')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Analysis'), 'Root-caused');
    await user.type(screen.getByLabelText('Search results'), 'missing');
    expect(await screen.findByText('No results match these filters.')).toBeInTheDocument();
    expect(screen.getByText('All results: Passed 1 · Failed 1 · Error 0')).toBeInTheDocument();
  });

  it('shows loading, independent errors, and can retry', async () => {
    let resolve;
    const pending = new Promise((done) => { resolve = done; });
    let offline = true;
    vi.stubGlobal('fetch', vi.fn((url) => {
      if (url.includes('/builds?')) return Promise.resolve(ok({ items: [], total: 0 }));
      if (offline) return pending;
      return Promise.resolve(ok({ items: [failed], total: 1, counts: { FAILED: 1 } }));
    }));
    render(<MemoryRouter><ExecutionResults executionId="EX-1" /></MemoryRouter>);
    expect(await screen.findByText('Loading test results…')).toHaveAttribute('role', 'status');
    expect(await screen.findByText('No build history available.')).toBeInTheDocument();
    resolve({ ok: false, status: 503, json: async () => ({ detail: 'Service down' }) });
    expect(await screen.findByRole('alert')).toHaveTextContent('Service down');
    offline = false;
    await userEvent.setup().click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Role rejected')).toBeInTheDocument();
  });
});
