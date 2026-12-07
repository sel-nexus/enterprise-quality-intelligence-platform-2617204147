/** Stored API text must remain inert in inventory list and detail views. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import App from '../App';

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/applications');
  delete window.__eqipXss;
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.__eqipXss;
});

it('renders ordinary stored application text in the inventory and detail', async () => {
  const user = userEvent.setup();
  const name = 'Benefits Portal';
  const description = 'A portal for employee benefits.';
  const record = {
    id: 'APP-normal', name, description, owner: 'Dana', segment: 'Insurance',
    capability: 'Benefits', technology: 'Java', lifecycle: 'UAT', criticality: 'Medium',
    score: 70, environment: 'QA', release: 'Not linked', governance: 'Not reviewed', updated: '2026-01-01',
  };
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const path = new URL(url, 'http://localhost');
    if (path.pathname === '/api/v1/overview') {
      return { ok: true, status: 200, json: async () => ({ total_applications: 1, high_criticality: 0, in_production: 0, below_quality_70: 0 }) };
    }
    if (path.pathname === '/api/v1/applications') {
      return { ok: true, status: 200, json: async () => ({ items: [record], total: 1, limit: 50, offset: 0 }) };
    }
    if (path.pathname === '/api/v1/applications/APP-normal') {
      return { ok: true, status: 200, json: async () => record };
    }
    if (path.pathname.startsWith('/api/v1/testing/')) {
      return { ok: true, status: 200, json: async () => ({ items: [], total: 0, limit: 100, offset: 0 }) };
    }
    throw new Error(`Unexpected API request: ${url}`);
  }));
  render(<App />);
  const link = await screen.findByRole('link', { name });
  expect(link).toHaveTextContent(name);
  await user.click(link);
  expect(await screen.findByRole('heading', { name })).toHaveTextContent(name);
  expect(screen.getByText(description)).toBeInTheDocument();
});

it('renders stored markup as text instead of executable elements', async () => {
  const user = userEvent.setup();
  const name = '<img src=x onerror="window.__eqipXss=1">';
  const description = '<script>window.__eqipXss=1</script>';
  const record = {
    id: 'APP-security', name, description, owner: 'Dana', segment: 'Insurance',
    capability: 'Benefits', technology: 'Java', lifecycle: 'UAT', criticality: 'Medium',
    score: 70, environment: 'QA', release: 'Not linked', governance: 'Not reviewed', updated: '2026-01-01',
  };
  vi.stubGlobal('fetch', vi.fn(async (url) => {
    const path = new URL(url, 'http://localhost');
    if (path.pathname === '/api/v1/overview') {
      return { ok: true, status: 200, json: async () => ({ total_applications: 1, high_criticality: 0, in_production: 0, below_quality_70: 0 }) };
    }
    if (path.pathname === '/api/v1/applications') {
      return { ok: true, status: 200, json: async () => ({ items: [record], total: 1, limit: 50, offset: 0 }) };
    }
    if (path.pathname === '/api/v1/applications/APP-security') {
      return { ok: true, status: 200, json: async () => record };
    }
    if (path.pathname.startsWith('/api/v1/testing/')) {
      return { ok: true, status: 200, json: async () => ({ items: [], total: 0, limit: 100, offset: 0 }) };
    }
    throw new Error(`Unexpected API request: ${url}`);
  }));
  const { container } = render(<App />);
  const link = await screen.findByRole('link', { name });
  expect(link).toHaveTextContent(name);
  expect(link.querySelector('img')).toBeNull();
  await user.click(link);
  const heading = await screen.findByRole('heading', { name });
  expect(heading).toHaveTextContent(name);
  expect(screen.getByText(description)).toBeInTheDocument();
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('script')).toBeNull();
  expect(window.__eqipXss).toBeUndefined();
});
