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
  return response.json();
}

export const getApplications = (limit = 50, offset = 0) => request(`/api/v1/applications?limit=${limit}&offset=${offset}`);
export const getApplication = (id) => request(`/api/v1/applications/${encodeURIComponent(id)}`);
export const createApplication = (payload) => request('/api/v1/applications', { method: 'POST', body: JSON.stringify(payload) });
export const updateApplication = (id, payload) => request(`/api/v1/applications/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
export const getOverview = () => request('/api/v1/overview');
