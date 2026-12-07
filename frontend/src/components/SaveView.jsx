/** Save a demand URL and segment as a browser-local view. */
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { useSavedViews } from '../data/bookmarks';

/** Offer saving only on demand routes whose search state is represented in the URL. */
export function SaveView() {
  const location = useLocation();
  const { workspace } = useWorkspace();
  const views = useSavedViews(workspace.persona);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  if (!/^\/demand(?:\/[^/]+){0,2}$/.test(location.pathname)) return null;
  function submit(event) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 80) { setMessage('Enter a name of 1–80 characters.'); return; }
    if (views.items.length >= 20) { setMessage('Remove a saved view before adding another (limit 20).'); return; }
    const item = { name: trimmed, path: location.pathname + location.search, segment: workspace.segment };
    if (views.save([...views.items, item])) { setName(''); setMessage('View saved in this browser.'); }
    else setMessage('Browser storage is unavailable; view was not saved.');
  }
  return <form className="filter-panel" onSubmit={submit}>
    <label>Saved view name<input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></label>{' '}
    <button className="button secondary" type="submit">Save current demand view</button>
    <span role="status"> {message}</span>
  </form>;
}
