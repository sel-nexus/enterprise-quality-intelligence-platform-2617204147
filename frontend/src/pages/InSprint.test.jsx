import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { MemoryRouter } from 'react-router-dom';
import InSprint from './InSprint';

const response = (body) => ({ ok: true, status: 200, json: async () => body });
const data = {
  options: { portfolio: ['Insurance'], project: ['Claims Hub'], squad: ['Claims quality'], sprint: ['Sprint 25'] },
  storyMetrics: { stories: 4, tickets: 6, onlyAutomated: 1, withoutTest: 1, manual: 1, other: 1 },
  testCategories: { Automated: 2, Manual: 1, 'Not Required': 1, 'Not Feasible': 1 },
  trends: [{ pi: 'PI-07', automationInSprint: 12, automationBacklog: 10, jiraTickets: 20, testCases: 16, stories: 15, completedStories: 13 }],
  defects: { items: [{ squad: 'Claims quality', total: 2, open: 1, closed: 1, withoutAcher: 1 }], totals: { squads: 6, total: 12, open: 6, closed: 6, withoutAcher: 6 }, offset: 0, limit: 5 },
};
const mount = (entry = '/') => render(<MemoryRouter initialEntries={[entry]}><InSprint /></MemoryRouter>);
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it('renders API values and applies filters, toggles and server-side pagination', async () => {
  const user = userEvent.setup();
  const fetchMock = vi.fn(async () => response(data));
  vi.stubGlobal('fetch', fetchMock);
  mount();
  expect(screen.getByRole('status')).toHaveTextContent('Loading sprint');
  expect(await screen.findByText('Unique linked tests:')).toHaveTextContent('5');
  expect(screen.getByText('Automated: 2 (40.0%)')).toBeInTheDocument();
  for (const name of ['Portfolio', 'Project', 'Squad', 'Sprint']) {
    expect(screen.getByLabelText(name, { exact: true })).toHaveAttribute('aria-label', name);
  }
  await user.selectOptions(screen.getByLabelText('Portfolio'), 'Insurance');
  await user.selectOptions(screen.getByLabelText('Project'), 'Claims Hub');
  await user.selectOptions(screen.getByLabelText('Squad'), 'Claims quality');
  expect(fetchMock.mock.calls.at(-1)[0]).toContain('squad=Claims+quality');
  await user.click(screen.getByRole('button', { name: 'Jira Tickets' }));
  expect(await screen.findByText(/linked ticket references/)).toHaveTextContent('Jira Tickets: 6 linked ticket references');
  await user.click(screen.getByRole('button', { name: 'Automation', exact: true }));
  expect(await screen.findByText(/2 of 5 unique linked tests/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Jira Trends' }));
  expect(await screen.findByRole('row', { name: /PI-07 12 10 20 16 15 13/ })).toBeInTheDocument();
  expect(within(screen.getByRole('row', { name: /All matching squads/ })).getByText('12')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Next squads' }));
  expect(fetchMock.mock.calls.at(-1)[0]).toContain('offset=5');
});

it('shows empty results without division errors', async () => {
  const empty = { ...data, storyMetrics: { stories: 0, tickets: 0, onlyAutomated: 0, withoutTest: 0, manual: 0, other: 0 }, testCategories: {}, trends: [], defects: { ...data.defects, items: [], totals: { squads: 0, total: 0, open: 0, closed: 0, withoutAcher: 0 } } };
  vi.stubGlobal('fetch', vi.fn(async () => response(empty)));
  mount();
  expect(await screen.findByText(/No defects match/)).toBeInTheDocument();
  expect(screen.getByText('Automated: 0 (0.0%)')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Next squads' })).toBeDisabled();
});

it('shows a recoverable service failure', async () => {
  const user = userEvent.setup();
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(response(data)));
  mount();
  expect(await screen.findByRole('alert')).toHaveTextContent('service unavailable');
  await user.click(screen.getByRole('button', { name: 'Retry' }));
  expect(await screen.findByText('Automated: 2 (40.0%)')).toBeInTheDocument();
});
