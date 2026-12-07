/** Edit persisted preferences for the selected fictional persona. */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { getProfile, saveProfilePreferences } from '../data/api';

/** Convert a comma-separated field to bounded, trimmed entries on submission. */
function entries(value) {
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

/** Render role details and a preference editor for the active demo persona. */
export default function Profile() {
  const { workspace } = useWorkspace();
  const persona = workspace.persona;
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setProfile(null);
    setForm(null);
    setError('');
    setNotice('');
    setLoading(true);
    getProfile(persona).then((record) => {
      if (!active) return;
      setProfile(record);
      setForm({ ...record.preferences, savedFilters: record.preferences.savedFilters.join(', '), favoriteApplications: record.preferences.favoriteApplications.join(', '), favoriteSegments: record.preferences.favoriteSegments.join(', ') });
    }).catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [persona, retry]);

  /** Submit to the API and preserve the form if saving fails. */
  async function save(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await saveProfilePreferences(persona, { ...form, savedFilters: entries(form.savedFilters), favoriteApplications: entries(form.favoriteApplications), favoriteSegments: entries(form.favoriteSegments) });
      setNotice('Preferences saved for this demo persona.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  const change = (field) => (event) => setForm((previous) => ({ ...previous, [field]: event.target.value }));
  return (
    <div className="content-wrap">
      <div className="page-heading">
        <div>
          <div className="eyebrow">PLATFORM · DEMONSTRATION</div>
          <h1>My Profile</h1>
          <p>Preferences for the selected demo persona.</p>
        </div>
      </div>
      <p className="scope-note">Persona selection is not login or authorization. Anyone with API access can read or change these shared demo preferences. Notifications and AI are simulated; no external messages or AI requests are sent.</p>
      {loading && <p role="status">Loading profile…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !profile && <button className="button secondary" onClick={() => setRetry((value) => value + 1)}>Retry profile</button>}
      {profile && profile.id === persona && form && <>
        <Panel title="Profile details" className="detail-panel" subtitle="Fictional role information">
          <div className="detail-grid">
            <div><strong>{profile.name}</strong><p>{profile.email}</p></div>
            <div><strong>{profile.role}</strong><p>Access presentation: {profile.access}</p></div>
            <div><strong>{profile.segment}</strong><p>Focus: {profile.focus}</p></div>
          </div>
        </Panel>
        <form onSubmit={save}>
          <div className="filter-panel">
            <h2>Saved items</h2>
            <p>Comma-separated entries. Application favorites use existing application IDs; segment names must match the workspace.</p>
            <div className="filter-grid">
              <label>Saved filters<input maxLength={2000} value={form.savedFilters} onChange={change('savedFilters')} /></label>
              <label>Favorite applications<input maxLength={2000} value={form.favoriteApplications} onChange={change('favoriteApplications')} /></label>
              <label>Favorite segments<input maxLength={500} value={form.favoriteSegments} onChange={change('favoriteSegments')} /></label>
            </div>
            <p><Link to="/applications">Browse application IDs</Link> · <Link to="/bookmarks">Open bookmarks</Link> · Segments: Insurance, CenterWell, Growth, Corporate Functions, Shared Tech.</p>
          </div>
          <div className="filter-panel">
            <h2>Preferences</h2>
            <p>Stored settings only, except the landing page used when switching personas.</p>
            <div className="filter-grid">
              <label>Notification preference<select value={form.notifications} onChange={change('notifications')}><option value="in-app">In-app (simulated)</option><option value="off">Off</option></select></label>
              <label>Dashboard preference<select value={form.dashboard} onChange={change('dashboard')}><option value="standard">Standard</option><option value="compact">Compact</option></select></label>
              <label>AI assistant preference<select value={form.assistant} onChange={change('assistant')}><option value="show">Show</option><option value="hide">Hide</option></select></label>
              <label>Default landing page<select value={form.landingPage} onChange={change('landingPage')}><option value="persona">Persona overview</option><option value="/applications">Applications</option><option value="/hth">HTH</option><option value="/demand">Demand</option><option value="/governance">Governance</option><option value="/reports">Reporting</option></select></label>
            </div>
            <div className="operations-actions"><button className="button primary" disabled={saving}>{saving ? 'Saving…' : 'Save preferences'}</button></div>
            <p role="status">{notice}</p>
          </div>
        </form>
      </>}
    </div>
  );
}
