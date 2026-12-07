/** Present a populated, explicitly simulated quality overview. */
import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, RefreshCw, Search, Sparkles } from 'lucide-react';
import { metrics, personas, personaViews, recommendations, segments, segmentExamples } from '../data/fixtures';
import { canSaveAction, filterSegmentExamples } from '../data/store';
import { useWorkspace } from '../context/WorkspaceContext';
import { MetricCard, Panel, Status } from '../components/Primitives';
import { getOverview } from '../data/api';

const filterFields = [
  ['application', 'Application'], ['release', 'Release'], ['environment', 'Environment'],
  ['productArea', 'Product Area'], ['risk', 'Risk Level'], ['quality', 'Quality Status'],
];

/** Show independent enterprise metrics and searchable, linked segment examples. */
export default function Overview() {
  const { workspace, toggleSaved } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const { view: routeView } = useParams();
  const [notice, setNotice] = useState('');
  const [inventory, setInventory] = useState(null);
  const [inventoryError, setInventoryError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let active = true;
    setInventory(null);
    setInventoryError('');
    getOverview().then((result) => { if (active) setInventory(result); })
      .catch((error) => { if (active) setInventoryError(error.message); });
    return () => { active = false; };
  }, [refresh]);
  const persona = personas.find((item) => item.id === workspace.persona) || personas[0];
  const view = Object.values(personaViews).find((item) => item.path === routeView) || personaViews[persona.access];
  const filters = Object.fromEntries(filterFields.map(([key]) => [key, params.get(key) || 'All']));
  const days = params.get('days') || '90';
  const search = params.get('search') || '';
  const selected = params.get('detail');
  const examples = filterSegmentExamples({ ...filters, days, segment: workspace.segment === 'All segments' ? 'All' : workspace.segment });
  const visibleSegments = segments.filter((segment) => examples.some((item) => item.segment === segment.name) && `${segment.name} ${segment.owner}`.toLowerCase().includes(search.trim().toLowerCase()));
  const detail = visibleSegments.find((segment) => segment.name === selected);
  const example = detail && segmentExamples.find((item) => item.segment === detail.name);
  const prioritized = view.metrics.map((label) => metrics.find((metric) => metric.label === label));
  const remaining = metrics.filter((metric) => !view.metrics.includes(metric.label));

  /** Preserve the other shareable overview filters while changing one value. */
  function setFilter(key, value) {
    const next = new URLSearchParams(params);
    if (!value || value === 'All' || (key === 'days' && value === '90')) next.delete(key);
    else next.set(key, value);
    if (key !== 'detail') next.delete('detail');
    setParams(next, { replace: key === 'search' });
  }

  return (
    <div className="content-wrap">
      <div className="breadcrumbs">WORKSPACE <span>/</span> OVERVIEW</div>
      <div className="page-heading">
        <div>
          <div className="eyebrow">ENTERPRISE QUALITY INTELLIGENCE</div>
          <h1>Quality at a glance</h1>
          <p>A connected view of quality, readiness, and risk across the enterprise.</p>
        </div>
        <button className="button secondary" onClick={() => { setNotice('Refreshing the database inventory count; other indicators remain illustrative.'); setRefresh((value) => value + 1); }}><RefreshCw size={16} aria-hidden="true" /> Refresh data</button>
      </div>
      <div className="context-row"><div><span className="context-label">YOUR VIEW</span> <strong>{persona.focus}</strong><span className="role-badge">{persona.access}</span></div><span>Illustrative snapshot · Last 90 days of linked examples</span></div>
      <p className="notice" role="status">{notice}</p>
      <section aria-label="Database inventory indicator">
        <div className="section-title"><div><h2>Application inventory</h2><p>Fictional records stored in MongoDB · unfiltered</p></div></div>
        {inventoryError ? <p role="alert">{inventoryError}</p> : inventory ? <div className="metric-grid"><MetricCard metric={{ label: 'Stored applications', value: String(inventory.total_applications) }} /></div> : <p role="status">Loading inventory count…</p>}
      </section>
      <section className="filter-panel" aria-label="Executive filters">
        <div><h2>Explore linked examples</h2><p>Filters narrow the segment examples below; enterprise snapshot values are fixed and are not recalculated.</p></div>
        <div className="filter-grid">
          {filterFields.map(([key, label]) => (
            <label key={key}>{label}
              <select aria-label={label} value={filters[key]} onChange={(event) => setFilter(key, event.target.value)}>
                <option value="All">All</option>
                {[...new Set(segmentExamples.map((item) => item[key]))].map((value) => <option key={value}>{value}</option>)}
              </select>
            </label>
          ))}
          <label>Date Range
            <select value={days} onChange={(event) => setFilter('days', event.target.value)}>
              <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="60">Last 60 days</option><option value="90">Last 90 days</option>
            </select>
          </label>
        </div>
        <p>Segment is selected in the header. Date range filters example age; counts and scores remain independent sample aggregates.</p>
      </section>
      <div className="section-title"><div><h2>{view.title} snapshot</h2><p>Role-focused sample indicators · enterprise-wide, not filtered</p></div><span className="subtle-tag">MOCK DATA</span></div>
      <div className="metric-grid">{prioritized.map((metric) => <MetricCard key={metric.label} metric={metric} />)}</div>
      <div className="section-title"><div><h2>Executive quality indicators</h2><p>Remaining illustrative enterprise measures</p></div></div>
      <div className="metric-grid additional-metrics">{remaining.map((metric) => <MetricCard key={metric.label} metric={metric} />)}</div>
      <div className="overview-grid">
        <Panel title="Segment quality" subtitle="Segment aggregates shown when a linked example matches the filters" className="segment-panel" action={<span className="subtle-tag">{visibleSegments.length} SHOWN</span>}>
          <div className="table-toolbar"><label className="search-field"><Search size={16} aria-hidden="true" /><span className="sr-only">Search segments or owners</span><input value={search} onChange={(event) => setFilter('search', event.target.value)} placeholder="Search segments or owners" /></label><span>{visibleSegments.length} shown</span></div>
          <div className="table-scroll"><table><thead><tr><th>Segment / owner</th><th>Applications</th><th>Active releases</th><th>Quality score</th><th>Automation maturity</th><th>Readiness</th><th>Production stability</th><th>Open defects</th><th>High risk apps</th><th>EQE compliance</th><th>Adoption</th><th>AI utilization</th><th>Trend</th></tr></thead>
            <tbody>{visibleSegments.map((segment) => {
              const record = segmentExamples.find((item) => item.segment === segment.name);
              return <tr key={segment.name}><td><button className="text-button" onClick={() => setFilter('detail', segment.name)} aria-label={`View ${segment.name} segment details`}>{segment.name}</button><small>{segment.owner}</small></td><td>{segment.apps}</td><td>{segment.releases}</td><td>{segment.score} / 100</td><td>{record.automation} / 100</td><td>{segment.readiness} / 100</td><td>{record.stability}%</td><td>{segment.defects} critical</td><td>{record.highRiskApps}</td><td>{record.compliance}%</td><td>{record.adoption} / 100</td><td>{record.ai} / 100</td><td>{segment.trend}</td></tr>;
            })}</tbody>
          </table></div>
          {visibleSegments.length === 0 && <div className="empty-state">No segments match your filters or search. Clear a filter or try another name.</div>}
          <div className="panel-foot">Counts, scores and trends are illustrative; methodology is not defined. Open defects shown are critical defects only.</div>
        </Panel>
        <Panel title="Leadership attention" subtitle="Enterprise sample risks · not filtered" className="attention-panel">
          <div className="attention-summary"><span>RELEASES AT RISK</span><strong>{metrics.find((item) => item.label === 'Releases at Risk').value}</strong><p>Upcoming releases with unresolved quality signals</p></div>
          {['Open Critical Defects', 'Applications at Risk', 'Quality Gate Failures'].map((label) => <div className="attention-row" key={label}><span>{label}</span><strong>{metrics.find((item) => item.label === label).value}</strong></div>)}
          <p className="attention-note">Prioritize evidence review with the responsible teams.</p>
        </Panel>
      </div>
      {detail && <Panel title={`${detail.name} segment details`} subtitle="One linked example, not the full portfolio; operational workspaces are upcoming." className="detail-panel" action={<button className="text-button" onClick={() => setFilter('detail', '')}>Close details</button>}>
        <div className="detail-grid">
          <div><strong>Application</strong><p>{example.application}</p></div><div><strong>Release</strong><p>{example.release}</p></div><div><strong>Test asset</strong><p>{example.testAsset}</p></div><div><strong>Execution history</strong><p>{example.execution}</p></div><div><strong>Governance compliance</strong><p>{example.governance}</p></div><div><strong>Quality trend over time</strong><p>Earlier → latest: {example.history.join(' → ')} / 100</p></div>
        </div>
      </Panel>}
      <Panel title="Recommended executive actions" subtitle="Illustrative decision support · human review required" className="recommendation-panel" action={<Sparkles size={19} aria-hidden="true" />}>
        <div className="recommendation-grid">{recommendations.map((item) => <article className="recommendation" key={item.id}><Status tone={item.priority === 'Attention' ? 'warning' : 'neutral'}>{item.priority}</Status><h3>{item.title}</h3><p>{item.detail}</p><button className="text-button" disabled={!canSaveAction(workspace.persona)} onClick={() => toggleSaved(item.id)}>{workspace.saved.includes(item.id) ? 'Remove saved action' : 'Save action'} <ArrowRight size={15} aria-hidden="true" /></button></article>)}</div>
        {!canSaveAction(workspace.persona) && <p className="permission-note">This demo persona has view-only access to saved actions. This is not an enterprise permission policy.</p>}
      </Panel>
    </div>
  );
}
