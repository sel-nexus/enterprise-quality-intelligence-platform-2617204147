/** Browse fictional workforce, graph and platform records from the API. */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useLocation } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { canSaveAction } from '../data/store';
import { decidePlatformReview, getPlatform } from '../data/api';

const links = [['Workforce', '/ai-agents'], ['Knowledge graph', '/knowledge-graph'], ['Test data', '/test-data'], ['Integrations', '/integrations'], ['Quality intelligence', '/quality-intelligence'], ['Administration', '/administration'], ['My profile', '/profile']];
const collections = { agents: ['agents', 'activity', 'reviews', 'policies'], graph: ['nodes', 'edges'], data: ['test-data'], integrations: ['integrations'], insights: ['insights'], admin: ['users', 'policies'], profile: ['users'] };
const titles = { agents: 'AI Agent Workforce', graph: 'Enterprise Knowledge Graph', data: 'Test Data Management', integrations: 'Integration Management', insights: 'Quality Intelligence', admin: 'Administration', profile: 'My Profile' };

/** Show linked records and permit a mock human review. */
export default function Platform({ view }) {
  const { workspace } = useWorkspace();
  const location = useLocation();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [version, setVersion] = useState(0);
  const [reason, setReason] = useState('');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const allowed = canSaveAction(workspace.persona);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setData(null);
    Promise.all(collections[view].map(async (kind) => [kind, await getPlatform(kind)]))
      .then((rows) => { if (active) setData(Object.fromEntries(rows)); })
      .catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view, version]);

  /** Submit a single human decision to the demo API. */
  async function decide(id, decision) {
    if (!allowed || saving) return;
    if (reason.trim().length < 3) { setError('Enter a decision reason of at least 3 characters.'); return; }
    setSaving(true);
    setError('');
    try {
      await decidePlatformReview(id, { decision, actor: workspace.persona, reason });
      setReason('');
      setNotice(`Review ${id} saved to MongoDB.`);
      setVersion((current) => current + 1);
    } catch (failure) { setError(failure.message); } finally { setSaving(false); }
  }

  const header = <>
    <div className="page-heading"><div><div className="eyebrow">PLATFORM · DEMONSTRATION</div><h1>{titles[view]}</h1><p>Explore fictional quality context and human oversight.</p></div></div>
    <nav className="demand-nav" aria-label="Platform workspaces">{links.map(([label, path]) => <Link key={path} to={path} aria-current={location.pathname === path ? 'page' : undefined}>{label}</Link>)}</nav>
    <p className="scope-note">Fictional records only: no agents run, no AI is invoked, and no integrations connect. Persona restrictions are UI-only, not authentication or authorization.</p>
  </>;
  if (loading) return <div className="content-wrap">{header}<p role="status">Loading platform records…</p></div>;
  if (!data) return <div className="content-wrap">{header}<p role="alert">{error || 'No platform data available.'}</p><button className="button secondary" onClick={() => setVersion((value) => value + 1)}>Retry</button></div>;
  const rows = (kind) => data[kind]?.items || [];
  const nodes = rows('nodes');
  return <div className="content-wrap">
    {header}
    {Object.values(data).some((page) => page.total > page.items.length) && <p className="scope-note">Only the first 100 records per collection are shown; counts and filters reflect loaded records.</p>}
    {error && <p role="alert">{error}</p>}
    <p role="status">{notice}</p>
    {view === 'agents' && <>
      <div className="metric-grid">{[['Configured agents', rows('agents').length], ['Sample active', rows('agents').filter((item) => item.status === 'Active').length], ['Pending review', rows('reviews').filter((item) => item.status === 'Pending').length]].map(([label, value]) => <div className="metric-card" key={label}><div className="metric-label">{label}</div><div className="metric-value">{value}</div><span>Fictional snapshot</span></div>)}</div>
      <Panel title="Agent catalog" className="detail-panel" subtitle="Statuses, accuracy and activity are simulated, not live.">
        <label>Search agents <input value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <div className="operations-list">{rows('agents').filter((item) => item.name.toLowerCase().includes(search.toLowerCase())).map((agent) => <details key={agent.id}><summary>{agent.name} · {agent.status}</summary><p>{agent.purpose} · {agent.executionsToday} sample executions · {agent.accuracy}% sample accuracy</p><p>Version {agent.version} · Prompt: {agent.prompt}</p><Link to={`/applications/${agent.applicationId}`}>Related application</Link></details>)}</div>
      </Panel>
      <Panel title="Human review queue" className="detail-panel" subtitle="One mock decision per finding, with an audit trail.">
        <label>Decision reason <input value={reason} onChange={(event) => setReason(event.target.value)} maxLength={500} /></label>
        {!allowed && <p>View-only demo persona; this control is not server authorization.</p>}
        <div className="operations-list">{rows('reviews').map((review) => <article key={review.id}><h3>{review.finding}</h3><p>{review.id} · {review.status} · confidence {review.confidence} · <Link to={`/applications/${review.applicationId}`}>Related application</Link></p>{review.history.map((event) => <p key={event.at}>{event.decision} · {event.actor} · {event.reason} · {event.at}</p>)}{review.status === 'Pending' && ['Approved', 'Rejected', 'Escalated'].map((decision) => <button key={decision} className="button secondary" disabled={!allowed || saving} onClick={() => decide(review.id, decision)}>{decision}</button>)}</article>)}</div>
      </Panel>
      <Panel title="Recent activity" className="detail-panel"><div className="operations-list">{rows('activity').map((item) => <p key={item.id}>{item.agentId} · {item.activity} · {item.status} · {item.time} · <Link to={`/applications/${item.applicationId}`}>Application</Link></p>)}</div></Panel>
      <Panel title="Governance policies" className="detail-panel"><div className="operations-list">{rows('policies').map((item) => <p key={item.id}>{item.name} · version {item.version} · confidence threshold {item.confidenceThreshold} · escalate to {item.escalation} · {item.promptManagement}</p>)}</div></Panel>
    </>}
    {view === 'graph' && <Panel title="Linked context" className="detail-panel" subtitle="Illustrative relationships, not automated impact analysis."><div className="operations-list">{nodes.map((node) => <p key={node.id}><strong>{node.type}: {node.name}</strong> · <Link to={`/applications/${node.applicationId}`}>Open application</Link>{node.suiteId && <> · <Link to={`/test-suites/${node.suiteId}`}>Open test suite</Link></>}</p>)}{rows('edges').map((edge) => <p key={edge.id}>{nodes.find((node) => node.id === edge.sourceId)?.name || edge.sourceId} — {edge.relation} → {nodes.find((node) => node.id === edge.targetId)?.name || edge.targetId}</p>)}</div></Panel>}
    {view === 'data' && <Panel title="Test data sets" className="detail-panel"><div className="operations-list">{rows('test-data').map((item) => <article key={item.id}><h3>{item.name}</h3><p>{item.segment} · {item.environment} · {item.dataType} · {item.sensitivity} · {item.masking} · {item.status}</p><p>Owner {item.owner} · Source {item.source} · Refresh {item.refreshDate} · Expires {item.expirationDate} · Usage {item.usage}</p><Link to={`/applications/${item.applicationId}`}>Application</Link> · <Link to={`/test-suites/${item.suiteId}`}>Test suite</Link></article>)}</div></Panel>}
    {view === 'integrations' && <Panel title="Simulated integration records" className="detail-panel" subtitle="All statuses and sync times are fictional. No external links or connections."><div className="operations-list">{rows('integrations').map((item) => <details key={item.id}><summary>{item.name} · {item.status} (simulated)</summary><p>{item.systemType} · {item.owner} · Last sync {item.lastSync} · {item.frequency} · Errors {item.errorCount}</p><p>{item.authentication} · {item.objects} · {item.retryRules} · {item.audit}</p></details>)}</div></Panel>}
    {view === 'insights' && <Panel title="Illustrative recommendations" className="detail-panel"><div className="operations-list">{rows('insights').map((item) => <article key={item.id}><h3>{item.name}</h3><p>{item.summary} · {item.source}</p><Link to={`/applications/${item.applicationId}`}>Open application</Link> · <Link to="/knowledge-graph">Explore graph</Link></article>)}</div><Link to="/post-deployment">Post-deployment monitoring</Link></Panel>}
    {(view === 'admin' || view === 'profile') && <Panel title={view === 'admin' ? 'Sample user repository' : 'Demo profile'} className="detail-panel"><p>Current persona: {workspace.persona} · Segment preference: {workspace.segment}. Change these in the header; preferences are local to this browser.</p><div className="operations-list">{rows('users').map((item) => <article key={item.id}><h3>{item.name}</h3><p>{item.email} · {item.role} · {item.segment} · {item.permissionLevel} · {item.status}</p><p>Access: {item.applicationAccess} · Authentication: {item.authenticationSource} · Last login: {item.lastLogin} · Manager: {item.manager} · Vendor: {item.vendor ? 'Yes' : 'No'} · Access review: {item.accessReviewDate}</p></article>)}</div>{view === 'admin' && <><Link to="/integrations">View integration records</Link><p>Policy: {rows('policies').map((item) => item.name).join(', ')}</p></>}</Panel>}
  </div>;
}
Platform.propTypes = { view: PropTypes.oneOf(Object.keys(collections)).isRequired };
