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
    const message = typeof detail === 'string' ? detail : response.status === 422 ? 'Please check the application fields.' : `Request failed (${response.status}).`;
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }
  return response.status === 204 ? null : response.json();
}

export const getApplications = (limit = 50, offset = 0) => request(`/api/v1/applications?limit=${limit}&offset=${offset}`);
export const getApplication = (id) => request(`/api/v1/applications/${encodeURIComponent(id)}`);
export const createApplication = (payload) => request('/api/v1/applications', { method: 'POST', body: JSON.stringify(payload) });
export const updateApplication = (id, payload) => request(`/api/v1/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
export const getOverview = () => request('/api/v1/overview');

/** Read a bounded testing page, optionally filtered by related identifiers. */
export function getTesting(kind, filters = {}) {
  const query = new URLSearchParams({ limit: '100', offset: '0', ...filters });
  return request(`/api/v1/testing/${kind}?${query}`);
}
export const getTestingDetail = (kind, id) => request(`/api/v1/testing/${kind}/${encodeURIComponent(id)}`);
export const saveSchedule = (payload, id) => request(`/api/v1/testing/schedules${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
export const scheduleAction = (id, action) => request(`/api/v1/testing/schedules/${encodeURIComponent(id)}${action === 'delete' ? '' : `/${action}`}`, { method: action === 'delete' ? 'DELETE' : 'POST' });
export const saveAsset = (payload, id) => request(`/api/v1/testing/test-assets${id ? `/${encodeURIComponent(id)}` : ''}`, { method: id ? 'PUT' : 'POST', body: JSON.stringify(payload) });
export const assetAction = (id, action) => request(`/api/v1/testing/test-assets/${encodeURIComponent(id)}/${action}`, { method: 'POST' });

/** Read a bounded collection of fictional quality records. */
export const getQuality = (kind) => request(`/api/v1/quality/${kind}?limit=100&offset=0`);
export const getQualityDetail = (kind, id) => request(`/api/v1/quality/${kind}/${encodeURIComponent(id)}`);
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
