/** Store bounded, per-persona saved demand views in this browser only. */
import { useEffect, useState } from 'react';

const KEY = 'eqip.savedViews.v1';

/** Reject paths that can normalize or decode outside the demand workspace. */
function safeDemandPath(path) {
  if (!/^\/demand(?:\/[^/?#]+){0,2}(?:\?[^#]*)?$/.test(path)) return false;
  try {
    return path.split('?')[0].split('/').slice(1).every((part) => {
      const decoded = decodeURIComponent(part);
      return decoded !== '.' && decoded !== '..' && !decoded.includes('/') && !decoded.includes('\\') && !/[\u0000-\u001f\u007f]/.test(decoded);
    });
  } catch {
    return false;
  }
}

/** Read a validated list without accepting external destinations. */
export function readViews(persona) {
  try {
    const all = JSON.parse(localStorage.getItem(KEY) || '{}');
    const rows = all && typeof all === 'object' && !Array.isArray(all) && Object.hasOwn(all, persona) ? all[persona] : [];
    return { available: true, items: Array.isArray(rows) ? rows.filter((row) => row && typeof row.name === 'string' && typeof row.path === 'string' && safeDemandPath(row.path) && typeof row.segment === 'string').slice(0, 20) : [] };
  } catch {
    return { available: false, items: [] };
  }
}

/** Share saved view operations while reporting browser storage failures. */
export function useSavedViews(persona) {
  const [state, setState] = useState(() => readViews(persona));
  useEffect(() => setState(readViews(persona)), [persona]);
  function save(items) {
    try {
      let all = JSON.parse(localStorage.getItem(KEY) || '{}');
      if (!all || typeof all !== 'object' || Array.isArray(all)) all = {};
      localStorage.setItem(KEY, JSON.stringify({ ...all, [persona]: items }));
      setState({ items, available: true });
      return true;
    } catch {
      setState((previous) => ({ ...previous, available: false }));
      return false;
    }
  }
  return { ...state, save };
}
