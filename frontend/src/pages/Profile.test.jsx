import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { Shell } from '../components/Shell';
import { WorkspaceProvider } from '../context/WorkspaceContext';
import Profile from './Profile';

const profile = { id: 'Executive Leadership', name: 'Maya Patel', email: 'demo01@example.com', role: 'Executive Leadership', access: 'Executive', focus: 'Enterprise quality', segment: 'Insurance', preferences: { savedFilters: [], favoriteApplications: ['APP-101'], favoriteSegments: ['Insurance'], notifications: 'in-app', dashboard: 'standard', assistant: 'show', landingPage: 'persona' } };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it('renders persona data and submits preference changes', async () => {
  const user = userEvent.setup();
  const fetcher = vi.fn(async () => ok(profile));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><WorkspaceProvider><Profile /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByText('Maya Patel')).toBeInTheDocument();
  expect(screen.getByText(/not login or authorization/)).toBeInTheDocument();
  await user.type(screen.getByLabelText('Saved filters'), 'High risk');
  await user.selectOptions(screen.getByLabelText('Default landing page'), '/applications');
  await user.click(screen.getByRole('button', { name: 'Save preferences' }));
  expect(await screen.findByText('Preferences saved for this demo persona.')).toBeInTheDocument();
  const [, options] = fetcher.mock.calls.find(([, request]) => request?.method === 'PUT');
  expect(JSON.parse(options.body)).toMatchObject({ savedFilters: ['High risk'], favoriteApplications: ['APP-101'], landingPage: '/applications' });
});

it('surfaces load failures and retries', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(ok(profile)));
  render(<MemoryRouter><WorkspaceProvider><Profile /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
  await user.click(screen.getByRole('button', { name: 'Retry profile' }));
  expect(await screen.findByText('Maya Patel')).toBeInTheDocument();
});

it('applies a stored landing page when the persona changes', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn(async () => ok({ ...profile, preferences: { ...profile.preferences, landingPage: '/applications' } })));
  function CurrentPath() { return <p data-testid="current-path">{useLocation().pathname}</p>; }
  render(<MemoryRouter><WorkspaceProvider><Shell><Routes><Route path="*" element={<CurrentPath />} /></Routes></Shell></WorkspaceProvider></MemoryRouter>);
  await user.selectOptions(screen.getByLabelText('Demo persona'), 'Quality Engineer');
  expect(await screen.findByText('/applications')).toBeInTheDocument();
});

it('shows a rejected save without discarding edits', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok(profile)).mockResolvedValueOnce({ ok: false, status: 422, json: async () => ({ detail: 'Unknown favorite application.' }) }));
  render(<MemoryRouter><WorkspaceProvider><Profile /></WorkspaceProvider></MemoryRouter>);
  const field = await screen.findByLabelText('Favorite applications');
  await user.clear(field);
  await user.type(field, 'BAD');
  await user.click(screen.getByRole('button', { name: 'Save preferences' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Unknown favorite application.');
  expect(field).toHaveValue('BAD');
});
