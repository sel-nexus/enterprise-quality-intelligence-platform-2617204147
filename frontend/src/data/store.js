/** Persist validated demonstration preferences without requiring a server. */
import { personas, personaViews, segments, segmentExamples, recommendations } from './fixtures';

export const STORAGE_KEY = 'eqip.workspace.v1';
export const defaults = { persona: 'Executive Leadership', segment: 'All segments', collapsed: false, saved: [], notificationsRead: false };

/** Normalize persisted preferences, rejecting invalid or obsolete values.
 * Args:
 *   value: Untrusted stored workspace data.
 * Returns:
 *   Safe workspace preferences.
 */
export function normalizeWorkspace(value) {
  const data = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    persona: personas.some((p) => p.id === data.persona) ? data.persona : defaults.persona,
    segment: ['All segments', ...segments.map((s) => s.name)].includes(data.segment) ? data.segment : defaults.segment,
    collapsed: typeof data.collapsed === 'boolean' ? data.collapsed : false,
    saved: Array.isArray(data.saved) ? [...new Set(data.saved.filter((id) => recommendations.some((r) => r.id === id)))] : [],
    notificationsRead: data.notificationsRead === true,
  };
}

/** Load local preferences, recovering from malformed or inaccessible storage. */
export function loadWorkspace(storage) {
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    return normalizeWorkspace(raw ? JSON.parse(raw) : null);
  } catch {
    return normalizeWorkspace(null);
  }
}

/** Save normalized preferences; return false when browser storage is unavailable. */
export function saveWorkspace(storage, value) {
  try {
    if (!storage) return false;
    storage.setItem(STORAGE_KEY, JSON.stringify(normalizeWorkspace(value)));
    return true;
  } catch {
    return false;
  }
}

/** Check whether a persona may save a sample action; this is not enterprise RBAC. */
export function canSaveAction(personaId) {
  const persona = personas.find((p) => p.id === personaId);
  return Boolean(persona && !['Read Only', 'Auditor', 'Vendor'].includes(persona.access));
}

/** Toggle a sample action only for a permitted persona and known recommendation. */
export function toggleSavedAction(workspace, id) {
  const state = normalizeWorkspace(workspace);
  if (!canSaveAction(state.persona) || !recommendations.some((item) => item.id === id)) return state;
  return { ...state, saved: state.saved.includes(id) ? state.saved.filter((item) => item !== id) : [...state.saved, id] };
}

/** Resolve a persona to an implemented overview landing, defaulting safely. */
export function personaLanding(personaId) {
  const persona = personas.find((item) => item.id === personaId) || personas[0];
  return `/overview/${personaViews[persona.access].path}`;
}

/** Filter linked segment examples without changing the independent enterprise snapshot. */
export function filterSegmentExamples(filters = {}) {
  return segmentExamples.filter((item) => {
    const fields = ['segment', 'application', 'release', 'environment', 'productArea', 'risk', 'quality'];
    return fields.every((field) => !filters[field] || filters[field] === 'All' || item[field] === filters[field]) &&
      (!filters.days || item.ageDays <= Number(filters.days));
  });
}
