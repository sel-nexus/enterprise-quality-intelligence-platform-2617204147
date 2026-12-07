/** Call the same-origin inventory API; never substitute local application data. */
const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

/** Send JSON to the backend and surface meaningful HTTP failures. */
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${base}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  } catch {
    throw new Error('Application service unavailable. Check the API connection and try again.');
  }
  if (!response.ok) {
    let detail;
    try { detail = (await response.json()).detail; } catch { detail = null; }
    const message = typeof detail === 'string' ? detail : response.status === 422 ? (Array.isArray(detail) && detail[0]?.msg ? detail[0].msg.replace(/^Value error, /, '') : 'Please check the submitted fields.') : `Request failed (${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

export const getApplications = (limit = 50, offset = 0) => request(`/api/v1/applications?limit=${limit}&offset=${offset}`);
export const getApplication = (id) => request(`/api/v1/applications/${encodeURIComponent(id)}`);
/** Browse fictional application master references with server-side filtering. */
export const getApplicationMaster = (kind, filters = {}) => request(`/api/v1/application-master/${encodeURIComponent(kind)}?${new URLSearchParams(filters)}`);
export const createApplication = (payload) => request('/api/v1/applications', { method: 'POST', body: JSON.stringify(payload) });
export const updateApplication = (id, payload) => request(`/api/v1/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
export const getOverview = () => request('/api/v1/overview');

/** Read or replace preferences for a fictional, self-selected persona. */
export const getProfile = (persona) => request(`/api/v1/profiles/${encodeURIComponent(persona)}`);
export const saveProfilePreferences = (persona, preferences) => request(`/api/v1/profiles/${encodeURIComponent(persona)}/preferences`, { method: 'PUT', body: JSON.stringify(preferences) });

/** Read a server-filtered page of fictional EQE events. */
export const getEqeLog = (filters) => request(`/api/v1/eqe-log?${new URLSearchParams(filters)}`);

/** Read a bounded page of fictional adoption snapshots. */
export const getAdoptionReport = (filters = {}) => request(`/api/v1/reports/adoption?${new URLSearchParams({ limit: '10', offset: '0', ...filters })}`);
/** Read report definitions and bounded, server-filtered report records. */
export const getReportCatalog = () => request('/api/v1/reports/catalog');
export const getReport = (key, filters = {}) => request(`/api/v1/reports/view/${encodeURIComponent(key)}?${new URLSearchParams(filters)}`);

/** Read fictional sprint metrics and a bounded squad-defects page. */
export const getInSprint = (filters = {}) => request(`/api/v1/testing/in-sprint?${new URLSearchParams(filters)}`);

/** Read a bounded testing page, optionally filtered by related identifiers. */
export function getTesting(kind, filters = {}) {
  const query = new URLSearchParams({ limit: '100', offset: '0', ...filters });
  return request(`/api/v1/testing/${kind}?${query}`);
}
export const getTestingDetail = (kind, id) => request(`/api/v1/testing/${kind}/${encodeURIComponent(id)}`);
/** Read a bounded page of simulated results or builds for a particular execution. */
export const getExecutionRecords = (id, kind, filters = {}) => request(`/api/v1/testing/executions/${encodeURIComponent(id)}/${kind}?${new URLSearchParams(filters)}`);
export const createSuite = (payload) => request('/api/v1/testing/suites', { method: 'POST', body: JSON.stringify(payload) });
export const saveSchedule = (payload, id) => request(`/api/v1/testing/schedules${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
export const scheduleAction = (id, action) => request(`/api/v1/testing/schedules/${encodeURIComponent(id)}${action === 'delete' ? '' : `/${action}`}`, { method: action === 'delete' ? 'DELETE' : 'POST' });
export const saveAsset = (payload, id) => request(`/api/v1/testing/test-assets${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
export const assetAction = (id, action) => request(`/api/v1/testing/test-assets/${encodeURIComponent(id)}/${action}`, { method: 'POST' });

/** Read a bounded collection of fictional quality records. */
export const getQuality = (kind, filters = {}) => request(`/api/v1/quality/${kind}?${new URLSearchParams({ limit: '100', offset: '0', ...filters })}`);
export const getQualityDetail = (kind, id) => request(`/api/v1/quality/${kind}/${encodeURIComponent(id)}`);
export const getReleaseSuites = (id, offset = 0) => request(`/api/v1/quality/releases/${encodeURIComponent(id)}/suites?limit=100&offset=${offset}`);
export const reviewRelease = (id, payload) => request(`/api/v1/quality/releases/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify(payload) });
export const waiveGate = (id, gate, payload) => request(`/api/v1/quality/releases/${encodeURIComponent(id)}/gates/${encodeURIComponent(gate)}/waiver`, { method: 'POST', body: JSON.stringify(payload) });

/** Read persisted demand and its bounded capacity snapshots. */
export const getDemand = () => request('/api/v1/demand?limit=100&offset=0');
export const getCapacity = () => request('/api/v1/demand/capacity?limit=100&offset=0');
export const createDemand = (payload) => request('/api/v1/demand', { method: 'POST', body: JSON.stringify(payload) });
export const triageDemand = (id, payload) => request(`/api/v1/demand/${encodeURIComponent(id)}/triage`, { method: 'POST', body: JSON.stringify(payload) });
export const approveDemand = (id, payload) => request(`/api/v1/demand/${encodeURIComponent(id)}/approval`, { method: 'POST', body: JSON.stringify(payload) });

/** Read bounded fictional platform records and persist mock decisions. */
export const getPlatform = (kind) => request(`/api/v1/platform/${encodeURIComponent(kind)}?limit=100&offset=0`);
export const decidePlatformReview = (id, payload) => request(`/api/v1/platform/reviews/${encodeURIComponent(id)}/decision`, { method: 'POST', body: JSON.stringify(payload) });
export const updatePlatformUser = (id, payload) => request(`/api/v1/platform/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
/** Manage fictional configuration and inspect bounded history and local health. */
export const getAdminSettings = () => request('/api/v1/platform/admin/settings');
export const saveAdminSetting = (id, payload) => request(`/api/v1/platform/admin/settings/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
export const getAdminAudit = (offset = 0) => request(`/api/v1/platform/admin/audit?limit=20&offset=${offset}`);
export const getAdminHealth = () => request('/api/v1/platform/admin/health');

/** Read sample environments and persist self-declared demo actions. */
export const getEnvironments = (filters = {}) => request(`/api/v1/environments?${new URLSearchParams({ limit: '10', offset: '0', ...filters })}`);
export const reserveEnvironment = (id, payload) => request(`/api/v1/environments/${encodeURIComponent(id)}/reservations`, { method: 'POST', body: JSON.stringify(payload) });
export const assessEnvironment = (id, payload) => request(`/api/v1/environments/${encodeURIComponent(id)}/readiness`, { method: 'POST', body: JSON.stringify(payload) });
