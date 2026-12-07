/** Manage fictional user records and inspect existing configuration workspaces. */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { personas, segments } from '../data/fixtures';
import { getPlatform, updatePlatformUser } from '../data/api';
import AdminSettings from './AdminSettings';

/** Display a searchable repository with explicitly simulated administrative edits. */
export default function Administration() {
  const { workspace } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [drafts, setDrafts] = useState({});
  const admin = workspace.persona === 'Platform Administrator';
  useEffect(() => {
    let active = true;
    setData(null);
    setError('');
    Promise.all([getPlatform('users'), getPlatform('policies')]).then(([users, policies]) => {
      if (active) { setData({ users, policies }); setDrafts({}); }
    }).catch((failure) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [revision]);
  const search = params.get('search') || '';
  const segment = params.get('segment') || '';
  const status = params.get('status') || '';
  const role = params.get('role') || '';
  function filter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  }
  async function save(user) {
    if (!admin || saving) return;
    setSaving(true); setError(''); setNotice('');
    try {
      const draft = drafts[user.id] || { role: user.role, status: user.status };
      const updated = await updatePlatformUser(user.id, draft);
      setData((previous) => ({ ...previous, users: { ...previous.users, items: previous.users.items.map((item) => item.id === user.id ? updated : item) } }));
      setNotice(`${user.id} updated in the demo repository.`);
    } catch (failure) { setError(failure.message); } finally { setSaving(false); }
  }
  const users = data?.users.items.filter((user) => (!segment || user.segment === segment) && (!status || user.status === status) && (!role || user.role === role) && `${user.id} ${user.name} ${user.email} ${user.role}`.toLowerCase().includes(search.toLowerCase())) || [];
  return <div className="content-wrap">
    <div className="page-heading"><div><div className="eyebrow">PLATFORM · DEMONSTRATION</div><h1>Administration</h1><p>Fictional user repository and available platform settings.</p></div></div>
    <p className="scope-note">Persona restrictions are UI-only, not authentication or authorization. Anyone with API access can change demo records. User status and role do not grant or revoke access.</p>
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice}</p>
    {!data && !error && <p role="status">Loading administration records…</p>}
    {!data && error && <button className="button secondary" onClick={() => setRevision((value) => value + 1)}>Retry</button>}
    {data && <>
      {data.users.total > data.users.items.length && <p className="scope-note">Only the first 100 users are loaded; filters apply to these records.</p>}
      <Panel title="User repository" className="detail-panel" subtitle="Search the loaded sample. Select Platform Administrator to edit simulated role and status.">
        <div className="filter-grid">
          <label>Search users<input value={search} onChange={(event) => filter('search', event.target.value)} /></label>
          <label>Segment<select value={segment} onChange={(event) => filter('segment', event.target.value)}><option value="">All segments</option>{segments.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
          <label>Role<select value={role} onChange={(event) => filter('role', event.target.value)}><option value="">All roles</option>{[...new Set(data.users.items.map((item) => item.role))].sort().map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Status<select value={status} onChange={(event) => filter('status', event.target.value)}><option value="">All statuses</option>{[...new Set(data.users.items.map((item) => item.status))].map((item) => <option key={item}>{item}</option>)}</select></label>
        </div>
        {!users.length && <p className="empty-state">No users match these filters.</p>}
        <div className="operations-list">{users.map((user) => {
          const draft = drafts[user.id] || { role: user.role, status: user.status };
          return <details key={user.id}><summary>{user.name} · {user.id} · {user.role} · {user.status}</summary>
            <p>{user.email} · Segment: {user.segment} · Application access: {user.applicationAccess} · Permission level: {user.permissionLevel}</p>
            <p>Last login: {user.lastLogin} · Authentication: {user.authenticationSource} · Manager: {user.manager} · Vendor: {user.vendor ? 'Yes' : 'No'} · Access review: {user.accessReviewDate}</p>
            <div className="filter-grid">
              <label>Role for {user.id}<select disabled={!admin || saving} value={draft.role} onChange={(event) => setDrafts((previous) => ({ ...previous, [user.id]: { ...draft, role: event.target.value } }))}>{!personas.some((p) => p.role === draft.role) && <option>{draft.role}</option>}{personas.map((item) => <option key={item.id}>{item.role}</option>)}</select></label>
              <label>Status for {user.id}<select disabled={!admin || saving} value={draft.status} onChange={(event) => setDrafts((previous) => ({ ...previous, [user.id]: { ...draft, status: event.target.value } }))}>{!['Active', 'Inactive'].includes(draft.status) && <option>{draft.status}</option>}<option>Active</option><option>Inactive</option></select></label>
            </div>
            <button className="button secondary" disabled={!admin || saving || !['Active', 'Inactive'].includes(draft.status)} onClick={() => save(user)}>Save {user.id}</button>
          </details>;
        })}</div>
      </Panel>
      <Panel title="Available configuration" className="detail-panel" subtitle="These links open existing sample records; they do not configure external systems.">
        <p><Link to="/applications">Application configuration</Link> · <Link to="/hth/schedules">Scheduler configuration</Link> · <Link to="/integrations">Integration records</Link> · <Link to="/governance">Governance rules</Link> · <Link to="/profile">Profile preferences</Link></p>
        <p>Policies: {data.policies.items.map((item) => `${item.name} (${item.version})`).join(', ') || 'None loaded'}.</p>
        <p>Settings, permissions, flags, change history and local health are available below. These records are illustrative and do not enforce platform behavior.</p>
      </Panel>
    </>}
    <AdminSettings admin={admin} actor={workspace.persona} />
  </div>;
}
