import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider, useWorkspace } from '../context/WorkspaceContext';
import { SaveView } from '../components/SaveView';
import Bookmarks from './Bookmarks';

const preferences = { savedFilters: ['High risk'], favoriteApplications: ['APP-101'], favoriteSegments: ['Insurance'], notifications: 'off', dashboard: 'standard', assistant: 'show', landingPage: 'persona' };
const ok = (body) => ({ ok: true, status: 200, json: async () => body });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

it('saves the current demand route and search in browser storage', async () => {
  const user = userEvent.setup();
  let profile = { id: 'Executive Leadership', preferences };
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    if (options.method === 'PUT') { profile = { ...profile, preferences: JSON.parse(options.body) }; return ok(profile); }
    if (url.includes('/profiles/')) return ok(profile);
    return ok({ id: 'APP-101', name: 'Claims Hub' });
  }));
  render(<MemoryRouter initialEntries={['/demand/pipeline?search=claims']}><WorkspaceProvider><SaveView /><Routes><Route path="/bookmarks" element={<Bookmarks />} /><Route path="*" element={<a href="/bookmarks">Bookmarks</a>} /></Routes></WorkspaceProvider></MemoryRouter>);
  await user.type(screen.getByLabelText('Saved view name'), 'Claims demand');
  await user.click(screen.getByRole('button', { name: 'Save current demand view' }));
  expect(screen.getByRole('status')).toHaveTextContent('View saved');
  expect(JSON.parse(localStorage.getItem('eqip.savedViews.v1'))['Executive Leadership'][0].path).toBe('/demand/pipeline?search=claims');
});

it('shows persisted favorites and removes one through the API', async () => {
  const user = userEvent.setup();
  let profile = { id: 'Executive Leadership', preferences };
  vi.stubGlobal('fetch', vi.fn(async (url, options = {}) => {
    if (options.method === 'PUT') { profile = { ...profile, preferences: JSON.parse(options.body) }; return ok(profile); }
    if (url.includes('/profiles/')) return ok(profile);
    return ok({ id: 'APP-101', name: 'Claims Hub' });
  }));
  render(<MemoryRouter><WorkspaceProvider><Bookmarks /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByRole('link', { name: /Claims Hub/ })).toHaveAttribute('href', '/applications/APP-101');
  await user.click(screen.getByRole('button', { name: 'Remove application: APP-101' }));
  expect(await screen.findByText(/No favorite applications/)).toBeInTheDocument();
  expect(profile.preferences.favoriteApplications).toEqual([]);
});

it('resolves browser-local suite favorites via the testing detail API', async () => {
  localStorage.setItem('eqip.hth.favorites.v1', JSON.stringify({ 'Executive Leadership': ['SUITE-201'] }));
  const fetcher = vi.fn(async (url) => url.includes('/profiles/') ? ok({ id: 'Executive Leadership', preferences: { ...preferences, favoriteApplications: [] } }) : ok({ id: 'SUITE-201', name: 'Claims regression suite' }));
  vi.stubGlobal('fetch', fetcher);
  render(<MemoryRouter><WorkspaceProvider><Bookmarks /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByRole('link', { name: /Claims regression suite/ })).toHaveAttribute('href', '/test-suites/SUITE-201');
  expect(fetcher.mock.calls.some(([url]) => url.includes('/testing/test-suites/SUITE-201'))).toBe(true);
});

it('validates blank and overlong names without writing a view', async () => {
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={['/demand']}><WorkspaceProvider><SaveView /></WorkspaceProvider></MemoryRouter>);
  const input = screen.getByLabelText('Saved view name');
  await user.type(input, '   ');
  await user.click(screen.getByRole('button', { name: 'Save current demand view' }));
  expect(screen.getByRole('status')).toHaveTextContent('Enter a name of 1–80 characters');
  expect(localStorage.getItem('eqip.savedViews.v1')).toBeNull();
  // A programmatic change can bypass the browser's maxLength constraint.
  fireEvent.change(input, { target: { value: 'x'.repeat(81) } });
  await user.click(screen.getByRole('button', { name: 'Save current demand view' }));
  expect(screen.getByRole('status')).toHaveTextContent('Enter a name of 1–80 characters');
  expect(localStorage.getItem('eqip.savedViews.v1')).toBeNull();
});

it('refuses a 21st view without altering the existing records', async () => {
  const items = Array.from({ length: 20 }, (_, index) => ({ name: `View ${index}`, path: '/demand', segment: 'Insurance' }));
  localStorage.setItem('eqip.savedViews.v1', JSON.stringify({ 'Executive Leadership': items }));
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={['/demand']}><WorkspaceProvider><SaveView /></WorkspaceProvider></MemoryRouter>);
  await user.type(screen.getByLabelText('Saved view name'), 'One too many');
  await user.click(screen.getByRole('button', { name: 'Save current demand view' }));
  expect(screen.getByRole('status')).toHaveTextContent('limit 20');
  expect(screen.getByLabelText('Saved view name')).toHaveValue('One too many');
  expect(JSON.parse(localStorage.getItem('eqip.savedViews.v1'))['Executive Leadership']).toEqual(items);
});

it('shows a write failure and keeps the name and existing saved view', async () => {
  const existing = [{ name: 'Existing', path: '/demand', segment: 'Insurance' }];
  localStorage.setItem('eqip.savedViews.v1', JSON.stringify({ 'Executive Leadership': existing }));
  const user = userEvent.setup();
  render(<MemoryRouter initialEntries={['/demand']}><WorkspaceProvider><SaveView /></WorkspaceProvider></MemoryRouter>);
  const setItem = Storage.prototype.setItem;
  const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (key, value) {
    if (key === 'eqip.savedViews.v1') throw new DOMException('quota', 'QuotaExceededError');
    return setItem.call(this, key, value);
  });
  try {
    await user.type(screen.getByLabelText('Saved view name'), 'New view');
    await user.click(screen.getByRole('button', { name: 'Save current demand view' }));
    expect(screen.getByRole('status')).toHaveTextContent('view was not saved');
    expect(screen.getByLabelText('Saved view name')).toHaveValue('New view');
    expect(JSON.parse(localStorage.getItem('eqip.savedViews.v1'))['Executive Leadership']).toEqual(existing);
  } finally { spy.mockRestore(); }
});

it('switches the displayed local views with the selected persona', async () => {
  localStorage.setItem('eqip.savedViews.v1', JSON.stringify({ 'Executive Leadership': [{ name: 'Leadership view', path: '/demand', segment: 'Insurance' }], Auditor: [{ name: 'Audit view', path: '/demand/pipeline', segment: 'Banking' }] }));
  vi.stubGlobal('fetch', vi.fn(async () => ok({ id: 'profile', preferences: { ...preferences, favoriteApplications: [] } })));
  function SwitchPersona() {
    const { update } = useWorkspace();
    return <button onClick={() => update({ persona: 'Auditor' })}>Switch to Auditor</button>;
  }
  const user = userEvent.setup();
  render(<MemoryRouter><WorkspaceProvider><SwitchPersona /><Bookmarks /></WorkspaceProvider></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Leadership view' })).toHaveAttribute('href', '/demand');
  await user.click(screen.getByRole('button', { name: 'Switch to Auditor' }));
  expect(await screen.findByRole('link', { name: 'Audit view' })).toHaveAttribute('href', '/demand/pipeline');
  expect(screen.queryByRole('link', { name: 'Leadership view' })).not.toBeInTheDocument();
});

it('reports a profile connection failure', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
  render(<MemoryRouter><WorkspaceProvider><Bookmarks /></WorkspaceProvider></MemoryRouter>);
  expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
});
