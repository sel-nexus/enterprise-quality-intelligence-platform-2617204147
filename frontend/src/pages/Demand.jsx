/** Present stored demand and illustrative capacity planning views. */
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { canSaveAction } from '../data/store';
import { segments } from '../data/fixtures';
import { approveDemand, createDemand, getApplications, getCapacity, getDemand, triageDemand } from '../data/api';

const links = [
  ['Demand Home', '/demand'], ['All Demand', '/demand/pipeline'], ['By Portfolio', '/demand/pipeline/portfolio'],
  ['New Intake', '/demand/intake'], ['Intake Queue', '/demand/intake/queue'],
  ['Backlog', '/demand/inventory/backlog'], ['Approved Demand', '/demand/inventory/approved'],
  ['Portfolio Roadmap', '/demand/portfolio/roadmap'], ['Initiative Forecast', '/demand/portfolio/forecast'],
  ['Resource Requests', '/demand/approvals'], ['Fieldglass Requests', '/demand/approvals/fieldglass'],
  ['Demand Insights', '/demand/reports'], ['Capacity Reports', '/demand/reports/capacity'],
];
const requestTypes = ['New Application Onboarding', 'Test Automation Request', 'Test Data Request', 'Environment Request', 'Quality Dashboard Request', 'AI Experiment Request', 'Integration Request', 'Reporting Request', 'Governance Exception Request', 'Platform Enhancement Request', 'Resource Request (Employee / Fieldglass)'];
const statuses = ['New', 'In Review', 'Queued', 'In Progress', 'On Hold', 'Delivered', 'Closed'];
const initial = { initiative: '', requestType: requestTypes[0], requestor: '', segment: 'Insurance', portfolio: 'Insurance', applicationId: '', priority: 'Medium', risk: 'Medium', requestedDate: '', goLiveDate: '', owner: '', squad: '', estimatedFte: '1', expectedValue: '', dependencies: '', skills: '', environment: '', testData: '', notes: '', attachments: '', riskReason: '' };

/** Display a demand workspace with real API state and mock-only permissions. */
export default function Demand() {
  const { view = 'home', section = '' } = useParams();
  const location = useLocation();
  const { workspace } = useWorkspace();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState(initial);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState('In Review');
  const [commitment, setCommitment] = useState('0');
  const [params, setParams] = useSearchParams();
  const search = params.get('search') || '';
  const setSearch = (value) => { const next = new URLSearchParams(params); if (value) next.set('search', value); else next.delete('search'); setParams(next, { replace: true }); };
  const [scenario, setScenario] = useState('0');
  const [notice, setNotice] = useState('');
  const allowed = canSaveAction(workspace.persona);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    Promise.all([getDemand(), getCapacity(), getApplications(100, 0)])
      .then(([demands, capacity, applications]) => { if (active) setData({ demands, capacity, applications }); })
      .catch((failure) => { if (active) { setData(null); setError(failure.message); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [version]);

  /** Save a new intake through the API. */
  async function submit(event) {
    event.preventDefault();
    if (!allowed || saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await createDemand({ ...form, estimatedFte: Number(form.estimatedFte) });
      setForm(initial);
      setNotice(`Intake ${result.id} saved to MongoDB.`);
      setVersion((value) => value + 1);
    } catch (failure) { setError(failure.message); } finally { setSaving(false); }
  }

  /** Persist a mock triage or approval decision. */
  async function decide(id, kind, decision) {
    if (!allowed || saving) return;
    if (reason.trim().length < 3) { setError('Enter a decision reason of at least 3 characters.'); return; }
    setSaving(true);
    setError('');
    try {
      if (kind === 'triage') await triageDemand(id, { status, actor: workspace.persona, reason });
      else await approveDemand(id, { decision, actor: workspace.persona, reason, committedFte: decision === 'Approved' ? Number(commitment) : 0 });
      setReason('');
      setNotice(`Decision for ${id} saved to MongoDB.`);
      setVersion((value) => value + 1);
    } catch (failure) { setError(failure.message); } finally { setSaving(false); }
  }

  /** Update one intake field. */
  function change(event) { setForm({ ...form, [event.target.name]: event.target.value }); }

  const nav = <nav className="demand-nav" aria-label="Demand workspaces">{links.map(([label, path]) => <Link key={path} to={path} aria-current={location.pathname === path ? 'page' : undefined}>{label}</Link>)}</nav>;
  const header = <><div className="page-heading"><div><div className="eyebrow">DEMAND MANAGEMENT · DEMONSTRATION</div><h1>Demand &amp; capacity</h1><p>Plan demand. Align capacity. Deliver quality.</p></div></div>{nav}<p className="scope-note">Fictional data and illustrative forecasts; Workday, Fieldglass and AI are not connected. Persona restrictions are UI-only, not authentication or authorization.</p></>;
  if (loading) return <div className="content-wrap">{header}<p role="status">Loading demand and capacity…</p></div>;
  if (!data) return <div className="content-wrap">{header}<p role="alert">{error || 'No demand data available.'}</p><button className="button secondary" onClick={() => setVersion((value) => value + 1)}>Retry</button></div>;

  const demands = data.demands.items.filter((item) => (workspace.segment === 'All segments' || item.segment === workspace.segment) && `${item.initiative} ${item.application} ${item.id}`.toLowerCase().includes(search.toLowerCase()));
  const snapshots = data.capacity.items.filter((item) => workspace.segment === 'All segments' || item.portfolio === workspace.segment);
  const now = new Date();
  const start = now.toISOString().slice(0, 10);
  const end = new Date(now.getTime() + 90 * 86400000).toISOString().slice(0, 10);
  const upcoming = demands.filter((item) => item.goLiveDate >= start && item.goLiveDate <= end && !['Delivered', 'Closed'].includes(item.status));
  const months = [...new Set(snapshots.map((item) => item.month))].filter((month) => month >= start.slice(0, 7)).sort().slice(0, 12);
  const firstMonth = snapshots.filter((item) => item.month === months[0]);
  const available = firstMonth.reduce((sum, item) => sum + item.availableFte, 0);
  const committed = upcoming.reduce((sum, item) => sum + item.committedFte, 0);
  const estimated = upcoming.reduce((sum, item) => sum + item.estimatedFte, 0);
  const atRisk = upcoming.filter((item) => item.risk !== 'Low');
  const visible = demands.filter((item) => {
    if (view === 'intake' && section === 'queue') return ['New', 'In Review', 'Queued'].includes(item.status);
    if (view === 'inventory' && section === 'approved') return item.approvalStatus === 'Approved';
    if (view === 'inventory') return !['Delivered', 'Closed'].includes(item.status);
    if (view === 'approvals' && section === 'fieldglass') return item.requestType === 'Resource Request (Employee / Fieldglass)';
    return true;
  });
  const showForm = view === 'intake' && section !== 'queue';
  const showDashboard = view === 'home' || view === 'reports' || view === 'portfolio';

  return <div className="content-wrap">
    {header}
    {(data.demands.total > data.demands.items.length || data.capacity.total > data.capacity.items.length || data.applications.total > data.applications.items.length) && <p className="scope-note">Views use at most the first 100 records from each collection; counts and filters reflect only the loaded records.</p>}
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice}</p>
    {!allowed && <p className="scope-note">This demo persona has view-only controls.</p>}
    {showForm && <Panel title="New intake" className="detail-panel" subtitle="All requests are fictional; fields are stored in MongoDB.">
      <form className="filter-panel" onSubmit={submit}>
        <div className="filter-grid">
          <label>Initiative name<input name="initiative" value={form.initiative} onChange={change} required maxLength={120} /></label>
          <label>Request type<select name="requestType" value={form.requestType} onChange={change}>{requestTypes.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label>Requestor<input name="requestor" value={form.requestor} onChange={change} required maxLength={100} /></label>
          <label>Segment<select name="segment" value={form.segment} onChange={change}>{segments.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
          <label>Portfolio<select name="portfolio" value={form.portfolio} onChange={change}>{segments.map((item) => <option key={item.name}>{item.name}</option>)}</select></label>
          <label>Application<select aria-label="Application" name="applicationId" value={form.applicationId} onChange={change} required><option value="">Select application</option>{data.applications.items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Business priority<select name="priority" value={form.priority} onChange={change}>{['High', 'Medium', 'Low'].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Risk level<select name="risk" value={form.risk} onChange={change}>{['High', 'Medium', 'Low'].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Requested date<input type="date" name="requestedDate" value={form.requestedDate} onChange={change} required /></label>
          <label>Target go-live date<input type="date" name="goLiveDate" value={form.goLiveDate} onChange={change} min={form.requestedDate} required /></label>
          <label>Estimated effort (FTE)<input type="number" name="estimatedFte" value={form.estimatedFte} onChange={change} min="0" max="10000" step="0.1" required /></label>
          {[['owner', 'Assigned owner'], ['squad', 'Team / squad'], ['expectedValue', 'Expected value'], ['dependencies', 'Dependencies'], ['skills', 'Skill requirements'], ['environment', 'Environment requirements'], ['testData', 'Test data requirements'], ['notes', 'Notes'], ['attachments', 'Attachment references'], ['riskReason', 'Risk reason']].map(([name, label]) => <label key={name}>{label}<input name={name} value={form[name]} onChange={change} maxLength={name === 'notes' ? 1000 : ['owner', 'squad'].includes(name) ? 100 : 500} /></label>)}
        </div>
        <div className="operations-actions"><button className="button primary" type="submit" disabled={!allowed || saving}>{saving ? 'Saving…' : 'Submit intake'}</button><Link to="/demand/intake/queue">View intake queue</Link></div>
      </form>
    </Panel>}
    {showDashboard && <>
      <div className="section-title"><h2>Illustrative next 90 days</h2><span>Based on go-live date of loaded active records · not enterprise metrics</span></div>
      <div className="metric-grid">{[['Total demand', `${estimated} FTE`], ['Committed demand', `${committed} FTE`], ['Capacity utilization', available ? `${Math.round(committed / available * 100)}%` : 'Not available'], ['At-risk initiatives', atRisk.length], ['Demand shortage', `${Math.max(0, estimated - available)} FTE`]].map(([label, value]) => <div className="metric-card" key={label}><div className="metric-label">{label}</div><div className="metric-value">{value}</div><span className="metric-change">Illustrative · loaded records</span></div>)}</div>
      <div className="overview-grid">
        <Panel title="Pipeline by status" subtitle="Next 90 days; FTE and record counts"><div className="operations-list">{['New', 'In Review', 'Queued', 'Approved', 'In Progress', 'On Hold'].map((state) => { const rows = upcoming.filter((item) => item.status === state); return <p key={state}>{state}: <strong>{rows.length}</strong> · {rows.reduce((sum, item) => sum + item.estimatedFte, 0)} FTE</p>; })}<Link to="/demand/pipeline">View pipeline</Link></div></Panel>
        <Panel title="Recent intake" subtitle="Loaded records, newest first"><div className="operations-list">{[...demands].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5).map((item) => <p key={item.id}>{item.initiative} · {item.portfolio} · {item.requestType} · {item.status}<small> · {item.createdAt}</small></p>)}<Link to="/demand/intake/queue">View queue</Link></div></Panel>
      </div>
      <Panel title="Portfolio demand ranking" className="detail-panel" subtitle="Next 90 days, estimated FTE from loaded records"><div className="operations-list">{segments.map((segment) => ({ name: segment.name, fte: upcoming.filter((item) => item.portfolio === segment.name).reduce((sum, item) => sum + item.estimatedFte, 0) })).sort((a, b) => b.fte - a.fte).map((item) => <p key={item.name}>{item.name} · <strong>{item.fte} FTE</strong></p>)}<Link to="/demand/pipeline/portfolio">View by portfolio</Link></div></Panel>
      <Panel title="Rolling 12-month demand versus capacity" className="detail-panel" subtitle="Stored fictional snapshots, FTE; confidence bounds are illustrative, not predictions.">
        <div className="table-scroll"><table><thead><tr><th>Month</th><th>Forecast demand</th><th>Available</th><th>Committed snapshot</th><th>Confidence range</th></tr></thead><tbody>{months.map((month) => { const rows = snapshots.filter((item) => item.month === month); return <tr key={month}><td>{month}</td><td>{rows.reduce((n, row) => n + row.forecastDemandFte, 0)}</td><td>{rows.reduce((n, row) => n + row.availableFte, 0)}</td><td>{rows.reduce((n, row) => n + row.committedFte, 0)}</td><td>{rows.reduce((n, row) => n + row.confidenceLowFte, 0)}–{rows.reduce((n, row) => n + row.confidenceHighFte, 0)}</td></tr>; })}</tbody></table></div>
      </Panel>
      <Panel title="Portfolio, squad and skill capacity" className="detail-panel" subtitle="Current sample month; snapshots are independent of subsequent approval decisions.">
        <div className="table-scroll"><table><thead><tr><th>Portfolio</th><th>Squad</th><th>Skill</th><th>Available FTE</th><th>Committed FTE</th><th>Over capacity</th></tr></thead><tbody>{firstMonth.map((row) => <tr key={row.id}><td>{row.portfolio}</td><td>{row.squad}</td><td>{row.skill}</td><td>{row.availableFte}</td><td>{row.committedFte}</td><td>{Math.max(0, row.committedFte - row.availableFte)}</td></tr>)}</tbody></table></div>
        <div className="filter-panel"><label>What-if additional available FTE <input type="number" value={scenario} onChange={(event) => setScenario(event.target.value)} min="0" max="10000" /></label><p>Illustrative gap with adjustment: {Math.max(0, estimated - available - (Number(scenario) || 0))} FTE. This scenario is not saved.</p></div>
      </Panel>
      <Panel title="At-risk insights · demonstration, not AI" className="detail-panel" subtitle="Human-entered risk and reason, not a prediction."><div className="operations-list">{atRisk.map((item) => <p key={item.id}><strong>{item.initiative}</strong> · {item.portfolio} · {item.goLiveDate} · {item.risk} · {item.riskReason || 'Reason not recorded'}</p>)}{!atRisk.length && <p>No at-risk records in this view.</p>}<p>Sample recommendation: review skill coverage and consider reallocating capacity with portfolio owners.</p><Link to="/demand/reports/capacity">View capacity reports</Link></div></Panel>
    </>}
    {!showForm && <Panel title={view === 'approvals' ? 'Demand approvals' : view === 'intake' ? 'Intake queue' : 'Demand pipeline'} className="detail-panel" subtitle="Search and decisions apply to the loaded sample records.">
      <div className="filter-panel"><label>Search demand or application <input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        {(view === 'intake' || view === 'approvals') && <div className="filter-grid"><label>Decision reason<input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} /></label><label>Triage status<select value={status} onChange={(event) => setStatus(event.target.value)}>{statuses.map((item) => <option key={item}>{item}</option>)}</select></label><label>Committed FTE<input type="number" value={commitment} onChange={(event) => setCommitment(event.target.value)} min="0" max="10000" step="0.1" /></label></div>}
      </div>
      <div className="table-scroll"><table><thead><tr><th>Initiative / ID</th><th>Portfolio / application</th><th>Type / requestor</th><th>Status / approval</th><th>FTE</th><th>Go live / risk</th>{(view === 'intake' || view === 'approvals') && <th>Action</th>}</tr></thead><tbody>{visible.map((item) => <tr key={item.id}><td><strong>{item.initiative}</strong><small>{item.id}</small><details><summary>Record details</summary><p>Priority: {item.priority} · Owner: {item.owner || 'Unassigned'} · Squad: {item.squad || 'Unassigned'}</p><p>Requested: {item.requestedDate} · Value: {item.expectedValue || 'Not recorded'}</p><p>Dependencies: {item.dependencies || 'None'} · Skills: {item.skills || 'None'}</p><p>Environment: {item.environment || 'None'} · Test data: {item.testData || 'None'}</p><p>Notes: {item.notes || 'None'} · Attachments: {item.attachments || 'None'}</p><p>Audit history: {(item.history || []).map((event) => `${event.type} · ${event.actor} · ${event.reason} · ${event.at}`).join(' | ') || 'None'}</p></details></td><td>{item.portfolio}<small><Link to={`/applications/${item.applicationId}`}>{item.application}</Link></small></td><td>{item.requestType}<small>{item.requestor}</small></td><td>{item.status}<small>{item.approvalStatus}</small></td><td>{item.estimatedFte} / {item.committedFte}</td><td>{item.goLiveDate}<small>{item.risk} · {item.riskReason || 'No reason'}</small></td>{(view === 'intake' || view === 'approvals') && <td>{view === 'intake' ? <button className="button secondary" disabled={!allowed || saving} onClick={() => decide(item.id, 'triage')}>Save triage</button> : <><button className="button secondary" disabled={!allowed || saving} onClick={() => decide(item.id, 'approval', 'Approved')}>Approve</button> <button className="button secondary" disabled={!allowed || saving} onClick={() => decide(item.id, 'approval', 'Rejected')}>Reject</button></>}</td>}</tr>)}</tbody></table></div>
      {!visible.length && <p className="empty-state">No demand records match this view.</p>}
    </Panel>}
  </div>;
}
