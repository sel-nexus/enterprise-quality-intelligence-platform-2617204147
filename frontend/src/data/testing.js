/** Load linked operational records from the API, without browser-storage fallback. */
import { useEffect, useState } from 'react';
import { getApplication, getApplications, getTesting, saveSchedule, scheduleAction } from './api';

/** Call inventory-specific endpoints and surface failures without a local fallback. */
async function inventoryRequest(path, options = {}) {
  const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  let response;
  try {
    response = await fetch(`${base}${path}`, options);
  } catch {
    throw new Error('Application service unavailable. Check the API connection and try again.');
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(typeof body.detail === 'string' ? body.detail : 'Please check the submitted file.');
  }
  return response.json();
}

/** Import JSON or CSV content as new test assets. */
export const importAssets = (format, content) => inventoryRequest('/api/v1/testing/test-assets/import', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ format, content }),
});

/** Read retained snapshots for one test asset. */
export const getAssetHistory = (id) => inventoryRequest(`/api/v1/testing/test-assets/${encodeURIComponent(id)}/history`);

/** Filter application records by search and selected inventory controls. */
export function filterApplications(applications, filters = {}) {
  const query = (filters.search || '').trim().toLowerCase();
  return applications.filter((app) =>
    (!query || [app.id, app.name, app.owner, app.technology].some (value => value.toLowerCase().includes(query))) &&
    ['segment', 'capability', 'lifecycle', 'criticality'].every((key) => !filters[key] || filters[key] === 'All' || app[key] === filters[key]) &&
    (!filters.quality || filters.quality === 'All' || (filters.quality === 'Below 70' ? app.score > 0 && app.score < 70 : app.score >= 70)));
}

/** Load one bounded page of each related collection. */
export async function loadOperations(applicationId = '') {
  const filters = applicationId ? { applicationId } : {};
  const [applications, suites, tests, executions, schedules] = await Promise.all([
    getApplications(100), getTesting('test-suites', filters), getTesting('test-assets', filters), getTesting('executions', filters), getTesting('schedules', filters),
  ]);
  const selected = applicationId && !applications.items.some((app) => app.id === applicationId)
    ? await getApplication(applicationId) : null;
  if (applicationId && !selected && !applications.items.some((app) => app.id === applicationId)) {
    throw new Error('Application not found');
  }
  return { applications: selected ? [...applications.items, selected] : applications.items, suites: suites.items, tests: tests.items, executions: executions.items, schedules: schedules.items,
    truncated: [applications, suites, tests, executions, schedules].some((page) => page.total > page.items.length) };
}

/** Persist a schedule and return the saved record. */
export const addSchedule = (input) => saveSchedule(input);
/** Change the status or delete a stored schedule. */
export const changeSchedule = (id, action) => scheduleAction(id, action);

/** Load testing records and expose an explicit refresh and error state. */
export function useOperations(enabled = true, applicationId = '') {
  const [data, setData] = useState({ applications: [], suites: [], tests: [], executions: [], schedules: [], truncated: false });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let active = true;
    setLoading(true);
    setError('');
    loadOperations(applicationId).then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision, enabled, applicationId]);
  return { data, loading, error, refresh: () => setRevision((value) => value + 1) };
}
