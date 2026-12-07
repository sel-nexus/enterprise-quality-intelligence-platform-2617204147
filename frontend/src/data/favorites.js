/** Keep demo suite favorites in this browser, separately for each selected persona. */
import { useEffect, useState } from 'react';

const KEY = 'eqip.hth.favorites.v1';

/** Read validated favorite IDs without treating browser storage as a server. */
function readFavorites(persona) {
  try {
    const value = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    const ids = value && typeof value === 'object' && !Array.isArray(value) ? value[persona] : [];
    return { ids: Array.isArray(ids) ? [...new Set(ids.filter((id) => typeof id === 'string'))] : [], available: true };
  } catch {
    return { ids: [], available: false };
  }
}

/** Expose browser-local favorites and report storage failures. */
export function useFavorites(persona) {
  const [state, setState] = useState(() => readFavorites(persona));
  useEffect(() => { setState(readFavorites(persona)); }, [persona]);
  function toggle(id) {
    const ids = state.ids.includes(id) ? state.ids.filter((item) => item !== id) : [...state.ids, id];
    try {
      let all;
      try { all = JSON.parse(window.localStorage.getItem(KEY) || '{}'); } catch { all = {}; }
      if (!all || typeof all !== 'object' || Array.isArray(all)) all = {};
      window.localStorage.setItem(KEY, JSON.stringify({ ...all, [persona]: ids }));
      setState({ ids, available: true });
    } catch {
      setState({ ids, available: false });
    }
  }
  return { ...state, toggle };
}
