import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import EqeLog from './EqeLog';

const event = {
  id: 'EVT-101', timestamp: '2025-05-01T10:30:00Z', summary: 'Execution completed',
  view: 'Executions', category: 'Execution', applicationId: 'APP-101', application: 'Claims Hub',
  segment: 'Insurance', environment: 'QA', status: 'Passed', executionId: 'EXE-101',
};
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const queryOf = (url) => new URL(url, 'http://localhost').searchParams;

function Location() {
  const location = useLocation();
  return <output aria-label="Current location">{location.pathname}{location.search}</output>;
}

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('shows loading, surfaces a service failure, and retries the same filtered request', async () => {
  const user = userEvent.setup();
  let resolveFirst;
  let resolveRetry;
  const fetcher = vi.fn()
    .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
    .mockImplementationOnce(() => new Promise((resolve) => { resolveRetry = resolve; }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter initialEntries={['/eqe-log?view=Executions&category=Execution&offset=5']}><EqeLog /></MemoryRouter>);

  expect(screen.getByRole('status')).toHaveTextContent('Loading EQE events');
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  await act(async () => resolveFirst({ ok: false, status: 503, json: async () => ({ detail: 'Event service unavailable' }) }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Event service unavailable');
  expect(screen.queryByRole('status')).not.toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('status')).toHaveTextContent('Loading EQE events');
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher.mock.calls[1][0]).toBe(fetcher.mock.calls[0][0]);
  expect(Object.fromEntries(queryOf(fetcher.mock.calls[1][0]))).toEqual({ view: 'Executions', limit: '5', offset: '5', category: 'Execution' });
  await act(async () => resolveRetry(ok({ items: [event], total: 6 })));
  expect(await screen.findByText('Execution completed')).toBeInTheDocument();
  expect(screen.getByText('6–6 of 6')).toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

it('shows an empty page and boundary controls when no events match', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => ok({ items: [], total: 0 })));
  render(<MemoryRouter><EqeLog /></MemoryRouter>);
  expect(await screen.findByText('No events on this page. Change filters or return to an earlier page.')).toBeInTheDocument();
  expect(screen.getByText('0 shown · 0 matching')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
});

it('combines navigable filters, resets the offset, and paginates in both directions', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn(async (url) => {
    const query = queryOf(url);
    const offset = Number(query.get('offset'));
    const items = Array.from({ length: offset === 5 ? 2 : 5 }, (_, index) => ({
      ...event, id: `EVT-${offset + index}`, summary: `Event ${offset + index + 1}`,
    }));
    return ok({ items, total: 7 });
  });
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter initialEntries={['/eqe-log?view=Deployments&category=Automation&offset=5&extra=keep']}><Location /><EqeLog /></MemoryRouter>);

  expect(await screen.findByText('Event 6')).toBeInTheDocument();
  expect(screen.getByText('6–7 of 7')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Deployments' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('Category')).toHaveValue('Automation');

  await user.click(screen.getByRole('button', { name: 'Executions' }));
  expect(await screen.findByText('Event 1')).toBeInTheDocument();
  expect(Object.fromEntries(queryOf(fetcher.mock.lastCall[0]))).toEqual({ view: 'Executions', limit: '5', offset: '0', category: 'Automation' });
  expect(screen.getByLabelText('Current location')).toHaveTextContent('/eqe-log?view=Executions&category=Automation&extra=keep');
  expect(screen.getByRole('button', { name: 'Executions' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
  expect(screen.getByText('1–5 of 7')).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Next' }));
  expect(await screen.findByText('Event 6')).toBeInTheDocument();
  expect(queryOf(fetcher.mock.lastCall[0]).get('offset')).toBe('5');
  expect(screen.getByLabelText('Current location')).toHaveTextContent('offset=5');
  expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();

  await user.selectOptions(screen.getByLabelText('Category'), 'Execution');
  expect(await screen.findByText('Event 1')).toBeInTheDocument();
  expect(Object.fromEntries(queryOf(fetcher.mock.lastCall[0]))).toEqual({ view: 'Executions', limit: '5', offset: '0', category: 'Execution' });
  expect(screen.getByLabelText('Current location')).not.toHaveTextContent('offset=');

  await user.click(screen.getByRole('button', { name: 'Next' }));
  await screen.findByText('Event 6');
  await user.click(screen.getByRole('button', { name: 'Previous' }));
  expect(await screen.findByText('Event 1')).toBeInTheDocument();
  expect(queryOf(fetcher.mock.lastCall[0]).get('offset')).toBe('0');
  expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
  await user.selectOptions(screen.getByLabelText('Category'), '');
  expect(await screen.findByText('Event 1')).toBeInTheDocument();
  expect(queryOf(fetcher.mock.lastCall[0]).has('category')).toBe(false);
});

it('falls back to valid defaults for invalid URL filters and offsets', async () => {
  const fetcher = vi.fn(async () => ok({ items: [], total: 0 }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter initialEntries={['/eqe-log?view=Unknown&category=Unknown&offset=-1']}><EqeLog /></MemoryRouter>);
  await screen.findByText('0 shown · 0 matching');
  expect(Object.fromEntries(queryOf(fetcher.mock.calls[0][0]))).toEqual({ view: 'All', limit: '5', offset: '0' });
  expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByLabelText('Category')).toHaveValue('');
});

it('renders event fields and links to application, execution, release and governance records', async () => {
  const user = userEvent.setup();
  const items = [
    event,
    { ...event, id: 'EVT-102', summary: 'Release deployed', executionId: null, releaseId: 'REL-301' },
    { ...event, id: 'EVT-103', summary: 'Procedure reviewed', executionId: null, procedureId: 'PROC-7' },
    { ...event, id: 'EVT-104', summary: 'Unlinked event', executionId: null },
  ];
  vi.stubGlobal('fetch', vi.fn(async () => ok({ items, total: 4 })));
  render(<MemoryRouter initialEntries={['/eqe-log']}>
    <Routes>
      <Route path="/eqe-log" element={<EqeLog />} />
      <Route path="/executions/:id" element={<p>Execution detail destination</p>} />
    </Routes>
  </MemoryRouter>);

  const row = (await screen.findByText('Execution completed')).closest('tr');
  expect(within(row).getByText('2025-05-01 10:30:00')).toBeInTheDocument();
  expect(within(row).getByText('EVT-101')).toBeInTheDocument();
  expect(within(row).getByText('Executions')).toBeInTheDocument();
  expect(within(row).getByText('Execution')).toBeInTheDocument();
  expect(within(row).getByText('Insurance')).toBeInTheDocument();
  expect(within(row).getByText('QA')).toBeInTheDocument();
  expect(within(row).getByText('Passed')).toBeInTheDocument();
  expect(within(row).getByRole('link', { name: 'Claims Hub' })).toHaveAttribute('href', '/applications/APP-101');
  expect(within(row).getByRole('link', { name: 'EXE-101' })).toHaveAttribute('href', '/executions/EXE-101');
  expect(screen.getByRole('link', { name: 'REL-301' })).toHaveAttribute('href', '/releases/REL-301');
  expect(screen.getByRole('link', { name: 'PROC-7' })).toHaveAttribute('href', '/governance/PROC-7');
  expect(within(screen.getByText('Unlinked event').closest('tr')).getByText('—')).toBeInTheDocument();
  await user.click(within(row).getByRole('link', { name: 'EXE-101' }));
  expect(screen.getByText('Execution detail destination')).toBeInTheDocument();
});

it('ignores a stale response when the view changes before a request finishes', async () => {
  const user = userEvent.setup();
  let resolveOld;
  const fetcher = vi.fn()
    .mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }))
    .mockResolvedValueOnce(ok({ items: [{ ...event, summary: 'Current result' }], total: 1 }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><EqeLog /></MemoryRouter>);
  await user.click(screen.getByRole('button', { name: 'Executions' }));
  expect(await screen.findByText('Current result')).toBeInTheDocument();
  await act(async () => resolveOld(ok({ items: [{ ...event, summary: 'Obsolete result' }], total: 1 })));
  expect(screen.getByText('Current result')).toBeInTheDocument();
  expect(screen.queryByText('Obsolete result')).not.toBeInTheDocument();
});
