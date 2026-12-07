/** Provide operational HTH views over the existing fictional testing records. */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel, MetricCard } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { getProfile, getQuality } from '../data/api';
import { useOperations } from '../data/testing';
import { useFavorites } from '../data/favorites';
import HthInventory from './HthInventory';

const titles = {
  analytics: 'Analytics', applications: 'Application View', triage: 'Triage',
  executions: 'Executions Triage', assignments: 'My Assignments', ai: 'AI In Testing',
  defects: 'Bugs/Defects', units: 'Unit Tests', configurations: 'Configurations',
  favorites: 'Favorited Test Suites', docs: 'HTH Docs & Support',
};

/** Show records and a meaningful empty state. */
function Records({ children, empty }) {
  return children.length ? <div className="operations-list">{children}</div> : <p className="empty-state">{empty}</p>;
}
Records.propTypes = { children: PropTypes.array.isRequired, empty: PropTypes.string.isRequired };

/** Explore linked sample records without implying external services are connected. */
export default function HthWorkspaces({ view }) {
  const { workspace } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [extra, setExtra] = useState({ releases: [], profile: null, truncated: false });
  const [extraLoading, setExtraLoading] = useState(false);
  const [extraError, setExtraError] = useState('');
  const [revision, setRevision] = useState(0);
  const needsRecords = view !== 'docs';
  const scope = params.get('applicationId') || '';
  const needsReleases = view === 'triage';
  const needsProfile = view === 'assignments';
  const { data, loading, error, refresh } = useOperations(needsRecords, scope);
  const favorites = useFavorites(workspace.persona);

  useEffect(() => {
    if (!needsReleases && !needsProfile) return undefined;
    let active = true;
    setExtraLoading(true);
    setExtraError('');
    Promise.all([
      needsReleases ? getQuality('releases', scope ? { applicationId: scope } : {}) : Promise.resolve(null),
      needsProfile ? getProfile(workspace.persona) : Promise.resolve(null),
    ]).then(([page, profile]) => {
      if (active) setExtra({ releases: page?.items || [], profile, truncated: Boolean(page && page.total > page.items.length) });
    }).catch((failure) => { if (active) setExtraError(failure.message); })
      .finally(() => { if (active) setExtraLoading(false); });
    return () => { active = false; };
  }, [needsReleases, needsProfile, workspace.persona, revision, scope]);

  if (needsRecords && (loading || extraLoading)) return <div className="content-wrap"><p role="status">Loading HTH records…</p></div>;
  if (needsRecords && (error || extraError)) return (
    <div className="content-wrap">
      <p role="alert">{error || extraError}</p>
      <button className="button secondary" onClick={() => { refresh(); setRevision((value) => value + 1); }}>Retry</button>
    </div>
  );

  const apps = data.applications.filter((app) => (workspace.segment === 'All segments' || app.segment === workspace.segment) && (!scope || app.id === scope));
  const ids = new Set(apps.map((app) => app.id));
  const suites = data.suites.filter((item) => ids.has(item.applicationId));
  const tests = data.tests.filter((item) => ids.has(item.applicationId));
  const runs = data.executions.filter((item) => ids.has(item.applicationId));
  const schedules = data.schedules.filter((item) => ids.has(item.applicationId));
  const releases = extra.releases.filter((item) => (workspace.segment === 'All segments' || item.segment === workspace.segment) && (!scope || item.applicationId === scope));
  const name = (id) => apps.find((item) => item.id === id)?.name || id;
  const failed = runs.filter((run) => ['Failed', 'Blocked'].includes(run.status));
  const search = params.get('search') || '';
  const matches = (...fields) => fields.some((field) => String(field || '').toLowerCase().includes(search.toLowerCase()));
  const suiteLink = (suite) => <Link to={`/test-suites/${encodeURIComponent(suite.id)}`}>{suite.name}</Link>;
  const runLink = (run) => <Link to={`/executions/${encodeURIComponent(run.id)}`}>{run.id}</Link>;
  const releaseLink = (release) => <Link to={`/releases/${encodeURIComponent(release.id)}`}>{release.name}</Link>;
  const appLink = (app) => <Link to={`/applications/${encodeURIComponent(app.id)}`}>{app.name}</Link>;
  let content;

  if (view === 'analytics') content = <>
    <div className="metric-grid">
      {[["Executions in sample", runs.length], ["Passed", runs.filter((item) => item.status === 'Passed').length], ["Failed or blocked", failed.length], ["Automated assets", tests.filter((item) => item.automation === 'Automated').length]].map(([label, value]) => <MetricCard key={label} metric={{ label, value: String(value) }} />)}
    </div>
    <div className="overview-grid">
      <Panel title="Investigate quality signals" subtitle="Counts use only the displayed bounded sample, not enterprise totals.">
        <p><Link to="/hth/application-view">Compare applications</Link> · {apps.length} applications in scope</p>
        <p><Link to="/hth/triage">Review triage</Link> · {failed.length} failed or blocked executions</p>
        <p><Link to="/hth/executions-triage">Inspect execution failures</Link></p>
      </Panel>
      <Panel title="Testing workspaces" subtitle="Explore records and simulation limitations.">
        <p><Link to="/hth/my-assignments">My Assignments</Link> · owner-matched sample work</p>
        <p><Link to="/hth/ai-in-testing">AI In Testing</Link> · human-authored guidance</p>
        <p><Link to="/hth/tests">Test cases</Link> · {tests.length} assets in the sample</p>
      </Panel>
    </div>
  </>;
  else if (view === 'applications') content = <Panel title="Application testing coverage" subtitle="Counts reflect the loaded sample, not full application coverage.">
    <Records empty="No applications match this segment or search.">{apps.filter((app) => matches(app.name, app.id, app.owner)).map((app) => <p key={app.id}>{appLink(app)} · {app.owner} · {tests.filter((item) => item.applicationId === app.id).length} assets · {runs.filter((item) => item.applicationId === app.id).length} executions · <Link to={`/hth/tests?applicationId=${encodeURIComponent(app.id)}`}>Open test inventory</Link></p>)}</Records>
  </Panel>;
  else if (view === 'triage') content = <div className="overview-grid">
    <Panel title="Failed and blocked executions" subtitle="Review the recorded failure, then inspect the execution.">
      <Records empty="No failed or blocked executions in the loaded sample.">{failed.map((run) => <p key={run.id}>{runLink(run)} · {name(run.applicationId)} · {run.status} · {run.failure}</p>)}</Records>
    </Panel>
    <Panel title="Release gate attention" subtitle="Stored gate status, not a calculated recommendation.">
      <Records empty="No release gates need attention in this segment.">{releases.filter((release) => ['Fail', 'Warning'].includes(release.gateStatus)).map((release) => <p key={release.id}>{releaseLink(release)} · {release.gateStatus} · {release.recommendation}</p>)}</Records>
    </Panel>
  </div>;
  else if (view === 'executions') content = <Panel title="Execution triage queue" subtitle="Failure reasons are stored sample descriptions; no analysis or rerun is performed.">
    <Records empty="No failed or blocked executions match this search.">{failed.filter((run) => matches(run.id, run.failure, name(run.applicationId))).map((run) => <p key={run.id}>{runLink(run)} · {name(run.applicationId)} · {run.environment} · {run.status} · {run.failure} · {run.date}</p>)}</Records>
  </Panel>;
  else if (view === 'assignments') {
    const owner = extra.profile?.name;
    content = <div className="overview-grid">
      <Panel title="Owned test assets" subtitle={`Exact owner-name match for ${owner || 'unknown profile'}; not an authenticated task queue.`}>
        <Records empty="No matching test assets in the loaded sample.">{tests.filter((item) => owner && item.owner === owner).map((item) => <p key={item.id}>{item.name} · {item.id} · {item.status} · <Link to={`/test-suites/${encodeURIComponent(item.suiteId)}`}>View suite</Link></p>)}</Records>
      </Panel>
      <Panel title="Owned schedules and suites" subtitle="No schedules are executed by this demo.">
        <Records empty="No matching suites or schedules in the loaded sample.">{[...suites.filter((item) => owner && item.owner === owner).map((item) => <p key={`suite-${item.id}`}>{suiteLink(item)} · {name(item.applicationId)} · {item.approval}</p>), ...schedules.filter((item) => owner && item.owner === owner).map((item) => <p key={`schedule-${item.id}`}>{item.name} · {item.status} · <Link to="/hth/schedules">Manage schedules</Link></p>)]}</Records>
      </Panel>
    </div>;
  } else if (view === 'ai') content = <div className="overview-grid">
    <Panel title="Review opportunities" subtitle="Simple deterministic suggestions based on loaded records; no AI model is running.">
      <p>{tests.filter((item) => item.automation === 'Manual').length} manual assets in scope. Review repeatable scenarios as potential automation candidates; eligibility is not assessed.</p>
      <p>{failed.length} executions are failed or blocked. Review their recorded reasons with the owner before suggesting remediation.</p>
      <p><Link to="/hth/tests?disposition=Manual">Review manual test cases</Link> · <Link to="/hth/executions-triage">Review execution failures</Link></p>
    </Panel>
    <Panel title="Human review" subtitle="Demonstration guidance, not generated analysis.">
      <p>Check requirements, test data and expected behavior before approving any proposed test. Do not use these examples as a release decision.</p>
      <Link to="/ai-agents">Explore simulated agent workforce</Link>
    </Panel>
  </div>;
  else if (view === 'defects' || view === 'units') content = <HthInventory view={view} scope={scope} segment={workspace.segment} />;
  else if (view === 'configurations') content = <div className="overview-grid">
    <Panel title="Schedule configuration" subtitle="Persisted sample settings; no external jobs run.">
      <Records empty="No schedules in this segment.">{schedules.map((item) => <p key={item.id}>{item.name} · {item.frequency} · {item.time} {item.timezone} · {item.environment} · {item.status}</p>)}</Records>
      <Link to="/hth/schedules">Manage schedules</Link>
    </Panel>
    <Panel title="Suite requirements" subtitle="Environment and data requirements stored on each sample suite.">
      <Records empty="No suites in this segment.">{suites.map((suite) => <p key={suite.id}>{suiteLink(suite)} · {suite.environment} · {suite.data}</p>)}</Records>
      <Link to="/environments">Explore environments</Link>
    </Panel>
  </div>;
  else if (view === 'favorites') content = <Panel title="Choose favorite suites" subtitle="Favorites are stored only in this browser for the selected demo persona, not in MongoDB or shared across devices.">
    {!favorites.available && <p role="alert">Browser storage is unavailable; favorite changes last only while this page is open.</p>}
    <p>{favorites.ids.length} saved favorite IDs. Only suites in the loaded sample and selected segment are shown.</p>
    <Records empty="No suites match this search or segment.">{suites.filter((suite) => matches(suite.name, suite.id, name(suite.applicationId))).sort((a, b) => Number(favorites.ids.includes(b.id)) - Number(favorites.ids.includes(a.id))).map((suite) => <p key={suite.id}>{suiteLink(suite)} · {name(suite.applicationId)} · {suite.owner} {' '}<button className="text-button" aria-pressed={favorites.ids.includes(suite.id)} onClick={() => favorites.toggle(suite.id)}>{favorites.ids.includes(suite.id) ? 'Remove favorite' : 'Add favorite'}: {suite.name}</button></p>)}</Records>
  </Panel>;
  else content = <div className="overview-grid">
    <Panel title="Working with the test harness" subtitle="Demo guide">
      <p>Start in Test Cases to search assets or create a draft suite. Open a suite to inspect its sample tests and execution history.</p>
      <p>Use Executions Triage to inspect failed and blocked runs, then review release gates before making a decision.</p>
      <p><Link to="/hth/tests">Open test cases</Link> · <Link to="/hth/executions-triage">Open execution triage</Link> · <Link to="/hth/releases">Open release readiness</Link></p>
    </Panel>
    <Panel title="Support and limitations">
      <p>This is a self-contained demonstration guide, not a support channel. No ticket, email, job, AI inference or external integration is initiated.</p>
      <p>For a failed record request use Retry on the affected page. Favorites are browser-local; test assets and schedules are stored by the demo API.</p>
      <Link to="/hth/configurations">Review sample configurations</Link>
    </Panel>
  </div>;

  return <div className="content-wrap">
    <div className="page-heading"><div><div className="eyebrow">HUMANA TEST HARNESS · SIMULATED</div><h1>{titles[view]}</h1><p>Fictional records for exploration. No live systems are connected.</p></div></div>
    {needsRecords && <p className="scope-note">{['defects', 'units'].includes(view) ? 'Inventory results are filtered and paginated across all matching records. The application selector contains a bounded sample.' : <>Showing at most the first 100 records per collection, plus a selected application when outside that sample{data.truncated || extra.truncated ? '; more records exist and are not included' : ''}. Segment filtering applies to loaded records. Select an application to load its testing records and releases.</>}</p>}
    {needsRecords && <section className="filter-panel" aria-label="Application selection"><label>Application scope<select value={scope} onChange={(event) => { const next = new URLSearchParams(params); if (event.target.value) next.set('applicationId', event.target.value); else next.delete('applicationId'); next.delete('offset'); setParams(next); }}><option value="">All loaded applications</option>{scope && !apps.some((app) => app.id === scope) && <option value={scope} disabled>Selected application outside segment ({scope})</option>}{data.applications.filter((app) => workspace.segment === 'All segments' || app.segment === workspace.segment).map((app) => <option key={app.id} value={app.id}>{app.name}</option>)}</select></label></section>}
    {['applications', 'executions', 'defects', 'units', 'favorites'].includes(view) && <section className="filter-panel" aria-label="Workspace filters"><label>Search records<input maxLength={120} value={search} onChange={(event) => { const next = new URLSearchParams(params); if (event.target.value) next.set('search', event.target.value); else next.delete('search'); next.delete('offset'); setParams(next, { replace: true }); }} /></label></section>}
    {content}
  </div>;
}
HthWorkspaces.propTypes = { view: PropTypes.oneOf(Object.keys(titles)).isRequired };
