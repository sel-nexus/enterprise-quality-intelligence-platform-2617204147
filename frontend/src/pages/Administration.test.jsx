import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import Administration from './Administration';

// The configuration panel has its own component tests and API contract fixtures.
vi.mock('./AdminSettings', () => ({ default: () => null }));

const record = { id: 'USER-02', name: 'Maya Patel', email: 'demo@example.com', role: 'Executive Leadership', segment: 'Insurance', status: 'Active', permissionLevel: 'Executive', applicationAccess: 'Claims Hub', authenticationSource: 'None', lastLogin: 'Never', manager: 'None', vendor: false, accessReviewDate: '2025-05-12' };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it('filters users and disables editing for non-administrators', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn(async (url) => ok({ items: url.includes('/users?') ? [record] : [], total: 1 })));
  render(<MemoryRouter><WorkspaceProvider><Administration /></WorkspaceProvider></MemoryRouter>);
  await user.click(await screen.findByText(/Maya Patel · USER-02/));
  expect(screen.getByRole('button', { name: 'Save USER-02' })).toBeDisabled();
  await user.type(screen.getByLabelText('Search users'), 'unmatched');
  expect(screen.getByText('No users match these filters.')).toBeInTheDocument();
});

it('shows a load failure and reloads both collections on retry', async () => {
  let offline = true;
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    if (offline && url.includes('/users?')) throw new Error('offline');
    return ok({ items: url.includes('/users?') ? [record] : [{ name: 'Access policy', version: 'v1' }], total: 1 });
  }));
  render(<MemoryRouter><WorkspaceProvider><Administration /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
  expect(screen.queryByText(/Maya Patel/)).not.toBeInTheDocument();
  offline = false;
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText(/Maya Patel · USER-02/)).toBeInTheDocument();
  expect(screen.getByText(/Access policy \(v1\)/)).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('retains the draft and original record after a failed save and can retry it', async () => {
  localStorage.setItem('eqip.workspace.v1', JSON.stringify({ persona: 'Platform Administrator' }));
  let stored = { ...record };
  let fail = true;
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    if (options.method === 'PATCH') {
      if (fail) return { ok: false, status: 503, json: async () => ({ detail: 'Save unavailable' }) };
      stored = { ...stored, ...JSON.parse(options.body) };
      return ok(stored);
    }
    return ok({ items: url.includes('/users?') ? [stored] : [], total: 1 });
  }));
  render(<MemoryRouter><WorkspaceProvider><Administration /></WorkspaceProvider></MemoryRouter>);
  await user.click(await screen.findByText(/Maya Patel · USER-02/));
  await user.selectOptions(screen.getByLabelText('Role for USER-02'), 'Auditor');
  await user.selectOptions(screen.getByLabelText('Status for USER-02'), 'Inactive');
  await user.click(screen.getByRole('button', { name: 'Save USER-02' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Save unavailable');
  expect(screen.getByText(/Maya Patel · USER-02 · Executive Leadership · Active/)).toBeInTheDocument();
  expect(screen.getByLabelText('Role for USER-02')).toHaveValue('Auditor');
  expect(screen.getByLabelText('Status for USER-02')).toHaveValue('Inactive');
  expect(stored).toEqual(record);
  fail = false;
  await user.click(screen.getByRole('button', { name: 'Save USER-02' }));
  expect(await screen.findByText('USER-02 updated in the demo repository.')).toBeInTheDocument();
  expect(screen.getByText(/Maya Patel · USER-02 · Auditor · Inactive/)).toBeInTheDocument();
  expect(stored).toMatchObject({ role: 'Auditor', status: 'Inactive' });
});

it('allows the demo administrator to save a role and status', async () => {
  localStorage.setItem('eqip.workspace.v1', JSON.stringify({ persona: 'Platform Administrator' }));
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => options.method === 'PATCH' ? ok({ ...record, ...JSON.parse(options.body), permissionLevel: 'Auditor' }) : ok({ items: url.includes('/users?') ? [record] : [], total: 1 })));
  render(<MemoryRouter><WorkspaceProvider><Administration /></WorkspaceProvider></MemoryRouter>);
  await user.click(await screen.findByText(/Maya Patel · USER-02/));
  await user.selectOptions(screen.getByLabelText('Role for USER-02'), 'Auditor');
  await user.selectOptions(screen.getByLabelText('Status for USER-02'), 'Inactive');
  await user.click(screen.getByRole('button', { name: 'Save USER-02' }));
  expect(await screen.findByText('USER-02 updated in the demo repository.')).toBeInTheDocument();
  expect(screen.getByText(/Maya Patel · USER-02 · Auditor · Inactive/)).toBeInTheDocument();
});
