/** Load linked operational records from the API, without browser-storage fallback. */
import { useEffect, useState } from 'react';
import { getApplications, getTesting, saveSchedule, scheduleAction } from './api';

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
  return { applications: applications.items, suites: suites.items, tests: tests.items, executions: executions.items, schedules: schedules.items,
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
