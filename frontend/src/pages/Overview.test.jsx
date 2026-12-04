/** Exercise the overview through accessible user interactions. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from '../App';
import { metrics } from '../data/fixtures';

beforeEach(() => { localStorage.clear(); window.history.replaceState({}, '', '/'); });
afterEach(cleanup);

describe('overview experience', () => {
  it('displays every executive indicator and filters linked examples without recalculating metrics', async () => {
    const user = userEvent.setup();
    render(<App />);
    for (const metric of metrics) expect(screen.getAllByText(metric.label).length).toBeGreaterThan(0);
    await user.selectOptions(screen.getByLabelText('Risk Level'), 'High');
    expect(screen.getByText('Maya Patel')).toBeInTheDocument();
    expect(screen.getByText('Avery Brooks')).toBeInTheDocument();
    expect(screen.queryByText('Jordan Lee')).not.toBeInTheDocument();
    expect(screen.getByText(/enterprise snapshot values are fixed/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Environment'), 'QA');
    expect(screen.getByText(/No segments match/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Risk Level'), 'All');
    expect(screen.getByText('Jordan Lee')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Date Range'), '7');
    expect(screen.getByText(/No segments match/)).toBeInTheDocument();
  });
  it('supports fixture-backed detail, URL filters, search and closing details', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText('Application'), 'Member Enrollment');
    expect(window.location.search).toContain('application=Member');
    expect(screen.queryByText('Maya Patel')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'View Growth segment details' }));
    const detail = screen.getByRole('heading', { name: 'Growth segment details' }).closest('section');
    expect(within(detail).getByText('Enrollment 5.1')).toBeInTheDocument();
    expect(within(detail).getByText('Enrollment smoke suite')).toBeInTheDocument();
    expect(within(detail).getByText('Smoke checks blocked')).toBeInTheDocument();
    expect(within(detail).getByText('Approval outstanding')).toBeInTheDocument();
    expect(within(detail).getByText(/78 → 76 → 73/)).toBeInTheDocument();
    await user.click(within(detail).getByRole('button', { name: 'Close details' }));
    expect(screen.queryByRole('heading', { name: 'Growth segment details' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Search segments or owners'), 'nobody');
    expect(screen.getByText(/No segments match/)).toBeInTheDocument();
  });
  it('switches persona landing and focus, restricts saving and persists preferences', async () => {
    const user = userEvent.setup();
    const view = render(<App />);
    await user.click(screen.getAllByRole('button', { name: 'Save action' })[0]);
    await user.selectOptions(screen.getByLabelText('Demo persona'), 'Quality Engineer');
    expect(window.location.pathname).toBe('/overview/testing');
    expect(screen.getByRole('heading', { name: 'Testing and delivery snapshot' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Demo persona'), 'Read Only User');
    expect(window.location.pathname).toBe('/overview/read-only');
    expect(screen.getByRole('button', { name: 'Remove saved action' })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('Segment'), 'Growth');
    view.unmount();
    render(<App />);
    expect(screen.getByLabelText('Demo persona')).toHaveValue('Read Only User');
    expect(screen.getByLabelText('Segment')).toHaveValue('Growth');
    expect(screen.getByRole('button', { name: 'Remove saved action' })).toBeDisabled();
    expect(screen.queryByText('Maya Patel')).not.toBeInTheDocument();
  });
  it('keeps future workspaces unavailable and explains mock refresh', async () => {
    const user = userEvent.setup();
    window.history.replaceState({}, '', '/applications');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Workspace unavailable' })).toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: 'Return to overview' }));
    await user.click(screen.getByRole('button', { name: 'Application Master' }));
    expect(screen.getByRole('complementary', { name: 'Workspace navigation' })).toHaveTextContent('Applications · upcoming');
    expect(screen.queryByRole('link', { name: 'Applications' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Refresh data' }));
    expect(screen.getByText(/no live refresh was performed/)).toBeInTheDocument();
  });
  it('renders the requested overview on a deep link and rejects an unknown view', () => {
    window.history.replaceState({}, '', '/overview/release?risk=High');
    const view = render(<App />);
    expect(screen.getByRole('heading', { name: 'Release readiness snapshot' })).toBeInTheDocument();
    expect(screen.getByLabelText('Risk Level')).toHaveValue('High');
    view.unmount();
    window.history.replaceState({}, '', '/overview/not-a-view');
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Workspace unavailable' })).toBeInTheDocument();
  });
});
