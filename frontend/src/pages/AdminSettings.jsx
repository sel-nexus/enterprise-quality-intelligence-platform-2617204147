/** Manage persisted demonstration settings, history, and local health. */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Panel } from '../components/Primitives';
import { getAdminSettings, saveAdminSetting, getAdminAudit, getAdminHealth } from '../data/api';

/** Display a bounded catalog of fictional settings and their audit history. */
export default function AdminSettings({ admin, actor }) {
  const [settings, setSettings] = useState(null);
  const [audit, setAudit] = useState(null);
  const [health, setHealth] = useState(null);
  const [offset, setOffset] = useState(0);
  const [drafts, setDrafts] = useState({});
  const [errors, setErrors] = useState({ catalog: '', health: '', audit: '', save: '' });
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    getAdminSettings().then((catalog) => {
      if (active) { setSettings(catalog); setErrors((previous) => ({ ...previous, catalog: '' })); }
    }).catch((failure) => { if (active) setErrors((previous) => ({ ...previous, catalog: failure.message })); });
    getAdminHealth().then((status) => {
      if (active) { setHealth(status); setErrors((previous) => ({ ...previous, health: '' })); }
    }).catch((failure) => { if (active) setErrors((previous) => ({ ...previous, health: failure.message })); });
    return () => { active = false; };
  }, [revision]);

  useEffect(() => {
    let active = true;
    getAdminAudit(offset).then((page) => {
      if (active) { setAudit(page); setErrors((previous) => ({ ...previous, audit: '' })); }
    }).catch((failure) => { if (active) setErrors((previous) => ({ ...previous, audit: failure.message })); });
    return () => { active = false; };
  }, [offset, revision]);

  async function save(item) {
    if (!admin || saving) return;
    setSaving(true); setErrors((previous) => ({ ...previous, save: '' })); setNotice('');
    try {
      const draft = drafts[item.id] || { value: item.value, enabled: item.enabled };
      const result = await saveAdminSetting(item.id, { ...draft, actor });
      setSettings((previous) => ({ ...previous, items: previous.items.map((row) => row.id === item.id ? result : row) }));
      setDrafts((previous) => { const next = { ...previous }; delete next[item.id]; return next; });
      setNotice(`${item.name} saved as a simulated setting.`);
      setOffset(0); setRevision((value) => value + 1);
    } catch (failure) { setErrors((previous) => ({ ...previous, save: failure.message })); } finally { setSaving(false); }
  }

  return <>
    <nav aria-label="Administration sections">
      <a href="#settings">Settings</a> · <a href="#audit">Audit history</a> · <a href="#platform-health">Platform health</a>
    </nav>
    {Object.values(errors).some(Boolean) && <p role="alert">{[...new Set(Object.values(errors).filter(Boolean))].join(' ')} <button className="button secondary" onClick={() => { setErrors((previous) => ({ ...previous, save: '' })); setRevision((value) => value + 1); }}>Retry settings</button></p>}
    <p role="status">{notice}</p>
    <div id="settings">
      <Panel title="Simulated configuration" subtitle="Demo records only. Changes do not enforce policy, alter other workspaces, connect systems, run jobs, or send messages.">
        <p>Permission actions: View, Create, Edit, Delete, Approve, Waive, Export, Configure, Execute, Administer.</p>
        {!settings && !errors.catalog && <p>Loading settings…</p>}
        {settings && <div className="operations-list">
          {settings.items.map((item) => {
            const draft = drafts[item.id] || { value: item.value, enabled: item.enabled };
            return <details key={item.id}>
              <summary>{item.category} · {item.name} · {item.enabled ? 'Enabled' : 'Disabled'}</summary>
              <label>Value for {item.name}
                <input maxLength={500} value={draft.value} disabled={!admin || saving} onChange={(event) => setDrafts((previous) => ({ ...previous, [item.id]: { ...draft, value: event.target.value } }))} />
              </label>
              <label>
                <input type="checkbox" checked={draft.enabled} disabled={!admin || saving} onChange={(event) => setDrafts((previous) => ({ ...previous, [item.id]: { ...draft, enabled: event.target.checked } }))} /> Enabled
              </label>
              <button className="button secondary" disabled={!admin || saving || !draft.value.trim()} onClick={() => save(item)}>Save setting {item.name}</button>
            </details>;
          })}
        </div>}
      </Panel>
    </div>
    <div id="audit">
      <Panel title="Audit history" subtitle="Self-declared actors; latest 100 changes per setting, not a tamper-proof security log.">
        {audit && !audit.items.length && <p>No setting changes recorded.</p>}
        {audit?.items.map((event) => <p key={event.eventId}>{event.at} · {event.actor} · {event.name}: {event.before.value} ({event.before.enabled ? 'enabled' : 'disabled'}) → {event.after.value} ({event.after.enabled ? 'enabled' : 'disabled'})</p>)}
        {audit && <div><button className="button secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 20))}>Previous audit page</button> <span>{audit.total ? offset + 1 : 0}–{Math.min(offset + audit.items.length, audit.total)} of {audit.total}</span> <button className="button secondary" disabled={offset + 20 >= audit.total} onClick={() => setOffset(offset + 20)}>Next audit page</button></div>}
      </Panel>
    </div>
    <div id="platform-health">
      <Panel title="Platform health" subtitle="Only the local API and MongoDB are checked. No external systems are contacted.">
        {health ? <p>API: {health.api} · Database: {health.database} · Settings: {health.settingsCount ?? 'unavailable'} · Users: {health.usersCount ?? 'unavailable'} · Integrations: {health.integrations} · Scheduler: {health.scheduler} · Notifications: {health.notifications}</p> : <p>Health unavailable or loading.</p>}
      </Panel>
    </div>
  </>;
}
AdminSettings.propTypes = { admin: PropTypes.bool.isRequired, actor: PropTypes.string.isRequired };
