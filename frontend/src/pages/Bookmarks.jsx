/** Bring together local saved views and persisted profile favorites. */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { getApplication, getProfile, getTestingDetail, saveProfilePreferences } from '../data/api';
import { useFavorites } from '../data/favorites';
import { useSavedViews } from '../data/bookmarks';

/** Resolve saved records through the API and allow users to remove favorites. */
export default function Bookmarks() {
  const { workspace, update } = useWorkspace();
  const persona = workspace.persona;
  const navigate = useNavigate();
  const views = useSavedViews(persona);
  const suites = useFavorites(persona);
  const [profile, setProfile] = useState(null);
  const [apps, setApps] = useState([]);
  const [suiteRecords, setSuiteRecords] = useState([]);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setProfile(null); setError('');
    getProfile(persona).then(async (record) => {
      const applications = await Promise.all(record.preferences.favoriteApplications.map(async (id) => {
        try { return await getApplication(id); } catch (failure) { return { id, error: failure.message }; }
      }));
      if (active) { setProfile(record); setApps(applications); }
    }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [persona, retry]);
  useEffect(() => {
    let active = true;
    Promise.all(suites.ids.map(async (id) => {
      try { return await getTestingDetail('test-suites', id); } catch (failure) { return { id, error: failure.message }; }
    })).then((records) => { if (active) setSuiteRecords(records); });
    return () => { active = false; };
  }, [persona, suites.ids.join('|')]);
  async function remove(field, value) {
    if (!profile || saving) return;
    setSaving(true); setError('');
    try {
      const latest = await getProfile(persona);
      const preferences = { ...latest.preferences, [field]: latest.preferences[field].filter((item) => item !== value) };
      await saveProfilePreferences(persona, preferences);
      setRetry((current) => current + 1);
    } catch (failure) { setError(failure.message); } finally { setSaving(false); }
  }
  return <div className="content-wrap">
    <div className="page-heading"><div><div className="eyebrow">WORKSPACE · DEMONSTRATION</div><h1>Bookmarks</h1><p>Return to saved demand views and favorites.</p></div></div>
    <p className="scope-note">Saved demand views and suite favorites are local to this browser and persona. Profile favorites are shared demo records in MongoDB. Personas are not authentication or authorization.</p>
    {error && <><p role="alert">{error}</p><button className="button secondary" onClick={() => setRetry((value) => value + 1)}>Retry profile</button></>}
    {(!views.available || !suites.available) && <p role="alert">Browser storage is unavailable; local bookmarks may not persist.</p>}
    <Panel title="Saved demand views" className="detail-panel" subtitle="Saves the demand route, search and selected segment; other form and scenario state is not saved.">
      {!views.items.length && <p>No saved demand views. Open a demand workspace to save one.</p>}
      <div className="operations-list">{views.items.map((item, index) => <p key={`${item.path}-${index}`}><Link to={item.path} onClick={() => update({ segment: item.segment })}>{item.name}</Link> · {item.segment} · {item.path} <button className="text-button" onClick={() => views.save(views.items.filter((_, position) => position !== index))}>Remove view: {item.name}</button></p>)}</div>
      <Link to="/demand">Open demand</Link>
    </Panel>
    <Panel title="Favorite applications" className="detail-panel" subtitle="Saved to the selected demo profile in MongoDB.">
      {!profile && !error && <p role="status">Loading profile favorites…</p>}
      {profile && !apps.length && <p>No favorite applications. Add application IDs in My Profile.</p>}
      <div className="operations-list">{apps.map((app) => <p key={app.id}>{app.error ? `${app.id} — ${app.error}` : <Link to={`/applications/${encodeURIComponent(app.id)}`}>{app.name} · {app.id}</Link>} <button className="text-button" disabled={saving} onClick={() => remove('favoriteApplications', app.id)}>Remove application: {app.id}</button></p>)}</div>
      <Link to="/profile">Edit profile favorites</Link>
    </Panel>
    <Panel title="Favorite segments and saved filters" className="detail-panel" subtitle="Profile filter names are notes, not executable saved views.">
      {profile && <><div className="operations-list">{profile.preferences.favoriteSegments.map((segment) => <p key={segment}><button className="text-button" onClick={() => { update({ segment }); navigate('/demand'); }}>{segment}</button> <button className="text-button" disabled={saving} onClick={() => remove('favoriteSegments', segment)}>Remove segment: {segment}</button></p>)}{profile.preferences.savedFilters.map((name) => <p key={name}>{name} · descriptive note <button className="text-button" disabled={saving} onClick={() => remove('savedFilters', name)}>Remove filter: {name}</button></p>)}</div>{!profile.preferences.favoriteSegments.length && !profile.preferences.savedFilters.length && <p>No segment favorites or filter notes.</p>}</>}
    </Panel>
    <Panel title="Favorite test suites" className="detail-panel" subtitle="Saved in this browser; names come from the testing API.">
      {!suites.ids.length && <p>No favorite suites.</p>}
      <div className="operations-list">{suiteRecords.map((suite) => <p key={suite.id}>{suite.error ? `${suite.id} — ${suite.error}` : <Link to={`/test-suites/${encodeURIComponent(suite.id)}`}>{suite.name} · {suite.id}</Link>} <button className="text-button" onClick={() => suites.toggle(suite.id)}>Remove suite: {suite.id}</button></p>)}</div>
      <Link to="/hth/favorites">Choose favorite suites</Link>
    </Panel>
  </div>;
}
