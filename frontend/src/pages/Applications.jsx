/** Present the persisted application inventory and linked simulated details. */
import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useWorkspace } from '../context/WorkspaceContext';
import { segments } from '../data/fixtures';
import { canSaveAction } from '../data/store';
import { filterApplications, useOperations } from '../data/testing';
import { createApplication, getApplication, getApplications, getOverview, updateApplication } from '../data/api';
import { MetricCard, Panel } from '../components/Primitives';

/** Show inventory controls or an application record for a deep link. */
export default function Applications() {
  const { appId } = useParams();
  const { workspace } = useWorkspace();
  const { data, loading: linksLoading, error: linksError, refresh: refreshLinks } = useOperations(Boolean(appId), appId || '');
  const [params, setParams] = useSearchParams();
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({ name: '', owner: '', segment: 'Insurance', capability: '', technology: '' });
  const [items, setItems] = useState([]);
  const [app, setApp] = useState(null);
  const [counts, setCounts] = useState(null);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);
  const allowed = canSaveAction(workspace.persona);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    const load = appId ? getApplication(appId).then((record) => ({ record })) : Promise.all([getApplications(50, offset), getOverview()]).then(([page, overview]) => ({ page, overview }));
    load.then((result) => {
      if (!active) return;
      if (result.record) setApp(result.record);
      else { setItems(result.page.items); setTotal(result.page.total); setCounts(result.overview); }
    }).catch((failure) => { if (active) setLoadError(failure.status === 404 ? 'Application not found.' : failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [appId, offset, revision]);

  /** Keep inventory filters shareable. */
  function setFilter(key, value) {
    const next = new URLSearchParams(params);
    if (!value || value === 'All') next.delete(key); else next.set(key, value);
    setParams(next, { replace: key === 'search' });
  }

  /** Save the application through the API. */
  async function submit(event) {
    event.preventDefault();
    if (!allowed || saving) return;
    setSaving(true);
    try {
      const payload = { ...form, technology: form.technology.trim() || 'Not recorded' };
      if (appId) setApp(await updateApplication(appId, payload));
      else await createApplication(payload);
      setForm({ name: '', owner: '', segment: 'Insurance', capability: '', technology: '' });
      setShowForm(false);
      setError('');
      setNotice('Application saved to the demonstration database.');
      setRevision((value) => value + 1);
    } catch (failure) { setError(failure.message); } finally { setSaving(false); }
  }

  if (loading) return <div className="content-wrap"><p role="status">Loading applications…</p></div>;
  if (loadError) return <div className="content-wrap"><p role="alert">{loadError}</p><button className="button secondary" onClick={() => setRevision((value) => value + 1)}>Retry</button><p><Link to="/applications">Return to applications</Link></p></div>;

  if (appId) {
    if (!app) return <div className="content-wrap"><h1>Application not found</h1><p><Link to="/applications">Return to applications</Link></p></div>;
    const suites = data.suites.filter((item) => item.applicationId === app.id);
    const executions = data.executions.filter((item) => item.applicationId === app.id);
    const tests = data.tests.filter((item) => item.applicationId === app.id);
    return (
      <div className="content-wrap">
        <div className="breadcrumbs"><Link to="/applications">APPLICATION MASTER</Link> / {app.id}</div>
        <div className="page-heading">
          <div><div className="eyebrow">APPLICATION DETAIL</div><h1>{app.name}</h1><p>{app.description}</p></div>
          <span className="status">{app.lifecycle}</span>
        </div>
        <p role="status" className="notice">{notice}</p>
        {allowed && <button className="button secondary" onClick={() => { setForm({ name: app.name, owner: app.owner, segment: app.segment, capability: app.capability, technology: app.technology }); setShowForm(!showForm); }}>Edit application</button>}
        {showForm && <form className="filter-panel" onSubmit={submit}>
          <h2>Edit application</h2>
          <div className="filter-grid">
            {['name', 'owner', 'capability', 'technology'].map((key) => <label key={key}>{{ name: 'Application name', owner: 'Owner', capability: 'Business capability', technology: 'Technology stack' }[key]}<input value={form[key]} required={key !== 'technology'} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>)}
            <label>Segment<select value={form.segment} onChange={(event) => setForm({ ...form, segment: event.target.value })}>{segments.map((segment) => <option key={segment.name}>{segment.name}</option>)}</select></label>
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="operations-actions"><button className="button primary" disabled={saving}>Save application</button><button className="button secondary" type="button" onClick={() => setShowForm(false)}>Cancel</button></div>
        </form>}
        <Panel title="Application summary" subtitle="Linked mock records; external system references do not connect.">
          <div className="detail-grid">
            <div><strong>Application ID</strong><p>{app.id}</p></div>
            <div><strong>Segment / capability</strong><p>{app.segment} / {app.capability}</p></div>
            <div><strong>Owner</strong><p>{app.owner}</p></div>
            <div><strong>Criticality / quality score</strong><p>{app.criticality} / {app.score || 'Not assessed'}</p></div>
            <div><strong>Technology stack</strong><p>{app.technology}</p></div>
            <div><strong>Environment mapping</strong><p>{app.environment} (unlinked sample label)</p><p><Link to={`/environments?applicationId=${encodeURIComponent(app.id)}`}>View linked environments</Link></p></div>
            <div><strong>Release history</strong><p>{app.release} (unlinked sample label)</p></div>
            <div><strong>Governance compliance</strong><p>{app.governance}</p></div>
            <div><strong>Test repository coverage</strong><p>{linksLoading ? 'Loading…' : linksError ? 'Unavailable' : `${tests.length} linked test cases`}</p></div>
          </div>
        </Panel>
        <Panel title="Application Master context" className="detail-panel" subtitle="Browse fictional linked context for this application.">
          <div className="operations-list">
            <p><Link to={`/applications/apis-services?application=${encodeURIComponent(app.id)}`}>APIs &amp; Services</Link> · browse linked records</p>
            <p><Link to={`/applications/technologies?application=${encodeURIComponent(app.id)}`}>Technologies &amp; Frameworks</Link> · recorded stack</p>
            <p><Link to={`/applications/dependencies?application=${encodeURIComponent(app.id)}`}>Dependencies</Link> · browse linked records</p>
            <p><Link to={`/applications/ownership?application=${encodeURIComponent(app.id)}`}>Ownership &amp; Contacts</Link> · browse linked records</p>
          </div>
        </Panel>
        {linksLoading && <p role="status">Loading linked testing records…</p>}
        {linksError && <p role="alert">Linked testing records unavailable: {linksError} <button onClick={refreshLinks}>Retry</button></p>}
        {data.truncated && <p className="scope-note">Linked testing records are limited to the first 100 per collection.</p>}
        {!linksLoading && !linksError && <Panel title="Test suites and execution history" className="detail-panel" subtitle="Select a linked record to inspect its sample evidence.">
          <div className="operations-list">
            {suites.length === 0 && <p>No suites linked yet.</p>}
            {suites.map((suite) => <p key={suite.id}><Link to={`/test-suites/${suite.id}`}>{suite.name}</Link> · {suite.approval}</p>)}
            {executions.map((run) => <p key={run.id}><Link to={`/executions/${run.id}`}>{run.id}</Link> · {run.status} · {run.date}</p>)}
          </div>
        </Panel>}
      </div>
    );
  }

  const filters = Object.fromEntries(['search', 'capability', 'lifecycle', 'criticality', 'quality'].map((key) => [key, params.get(key) || '']));
  const visible = filterApplications(items, { ...filters, segment: workspace.segment === 'All segments' ? 'All' : workspace.segment });
  const fields = [['capability', 'Capability filter'], ['lifecycle', 'Lifecycle Stage'], ['criticality', 'Criticality']];
  return (
    <div className="content-wrap">
      <div className="breadcrumbs">PLATFORM / APPLICATION MASTER</div>
      <div className="page-heading">
        <div><div className="eyebrow">APPLICATION INTELLIGENCE</div><h1>Application inventory</h1><p>Explore ownership, lifecycle and quality across linked sample applications.</p></div>
        <button className="button primary" disabled={!allowed} onClick={() => setShowForm(!showForm)}>Add application</button>
      </div>
      {!allowed && <p className="scope-note">This persona has view-only access to application changes.</p>}

      <p role="status" className="notice">{notice}</p>
      {showForm && <form className="filter-panel" onSubmit={submit}>
        <h2>Add application · fictional demo</h2>
        <div className="filter-grid">
          {['name', 'owner', 'capability', 'technology'].map((key) => <label key={key}>{ { name: 'Application name', owner: 'Owner', capability: 'Business capability', technology: 'Technology stack' }[key]}<input value={form[key]} required={key !== 'technology'} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>)}
          <label>Segment<select value={form.segment} onChange={(event) => setForm({ ...form, segment: event.target.value })}>{segments.map((segment) => <option key={segment.name}>{segment.name}</option>)}</select></label>
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="operations-actions"><button className="button primary" type="submit" disabled={saving}>Save application</button><button className="button secondary" type="button" onClick={() => setShowForm(false)}>Cancel</button></div>
      </form>}
      <div className="section-title"><div><h2>Inventory snapshot</h2><p>Counts reflect the small linked sample, not the enterprise total.</p></div></div>
      <div className="metric-grid">
        {[['Total applications', counts.total_applications], ['High criticality', counts.high_criticality], ['In production', counts.in_production], ['Below quality 70', counts.below_quality_70]].map(([label, value]) => <MetricCard key={label} metric={{ label, value: String(value) }} />)}
      </div>
      <section className="filter-panel" aria-label="Application filters">
        <h2>Filter applications</h2>
        <div className="filter-grid">
          <label>Search applications, owners, technologies<input value={filters.search} onChange={(event) => setFilter('search', event.target.value)} /></label>
          {fields.map(([key, label]) => <label key={key}>{label}<select value={filters[key] || 'All'} onChange={(event) => setFilter(key, event.target.value)}><option>All</option>{[...new Set(items.map((item) => item[key]))].map((value) => <option key={value}>{value}</option>)}</select></label>)}
          <label>Quality Score<select value={filters.quality || 'All'} onChange={(event) => setFilter('quality', event.target.value)}><option>All</option><option>Below 70</option><option>70 and above</option></select></label>
        </div>
      </section>
      <Panel title="Applications" subtitle={`${visible.length} matching on this page · ${total} total · filters apply to this page`} className="detail-panel" action={<button className="button secondary" onClick={() => setNotice(`Would export ${visible.length} application rows; no file was sent.`)}>Export</button>}>
        <div className="table-scroll"><table><thead><tr><th>Application</th><th>Business capability</th><th>Owner</th><th>Lifecycle</th><th>Criticality</th><th>Quality score</th><th>Technologies</th><th>Environment</th><th>Updated</th></tr></thead>
          <tbody>{visible.map((item) => <tr key={item.id}><td><Link to={`/applications/${item.id}`}>{item.name}</Link><small>{item.id}</small></td><td>{item.capability}</td><td>{item.owner}</td><td>{item.lifecycle}</td><td>{item.criticality}</td><td>{item.score || 'Not assessed'}</td><td>{item.technology}</td><td>{item.environment}</td><td>{item.updated}</td></tr>)}</tbody>
        </table></div>
        {visible.length === 0 && <p className="empty-state">No applications match these filters.</p>}
        <div className="operations-actions"><button className="button secondary" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Previous page</button><span>Records {total ? offset + 1 : 0}–{Math.min(offset + 50, total)} of {total}</span><button className="button secondary" disabled={offset + 50 >= total} onClick={() => setOffset(offset + 50)}>Next page</button></div>
      </Panel>
    </div>
  );
}
