/** Render linked HTH, test inventory, execution and schedule workspaces. */
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import PropTypes from 'prop-types';
import { useWorkspace } from '../context/WorkspaceContext';
import { canSaveAction } from '../data/store';
import { addSchedule, changeSchedule, useOperations } from '../data/testing';
import { MetricCard, Panel } from '../components/Primitives';

/** Describe a linked application for display. */
function appName(data, id) {
  return data.applications.find((item) => item.id === id)?.name || 'Unknown application';
}

/** Lay out a compact heading for each operational view. */
function Heading({ title, description }) {
  return (
    <div className="page-heading">
      <div><div className="eyebrow">HUMANA TEST HARNESS · SIMULATED</div><h1>{title}</h1><p>{description}</p></div>
    </div>
  );
}
Heading.propTypes = { title: PropTypes.string.isRequired, description: PropTypes.string.isRequired };

/** Display HTH workspaces and linked details using the same local snapshot. */
export default function Testing({ view }) {
  const { suiteId, executionId } = useParams();
  const { workspace } = useWorkspace();
  const { data, setData, available } = useOperations();
  const [params, setParams] = useSearchParams();
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [schedule, setSchedule] = useState({ name: '', applicationId: data.applications[0]?.id || '', suiteId: data.suites[0]?.id || '', environment: 'QA', frequency: 'Weekly', time: '08:00', timezone: 'America/New_York' });
  const allowed = canSaveAction(workspace.persona);
  const apps = data.applications.filter((app) => workspace.segment === 'All segments' || app.segment === workspace.segment);
  const appIds = new Set(apps.map((app) => app.id));
  const tests = data.tests.filter((item) => appIds.has(item.applicationId));
  const executions = data.executions.filter((item) => appIds.has(item.applicationId));
  const suite = data.suites.find((item) => item.id === suiteId);
  const execution = data.executions.find((item) => item.id === executionId);

  /** Create a schedule without connecting to an execution service. */
  function submitSchedule(event) {
    event.preventDefault();
    try {
      setData(addSchedule(data, schedule, workspace.persona));
      setSchedule({ ...schedule, name: '' });
      setError('');
      setNotice('Schedule saved locally; no real execution is scheduled.');
    } catch (failure) { setError(failure.message); }
  }

  /** Apply an authorized schedule action. */
  function updateSchedule(id, action) {
    try {
      setData(changeSchedule(data, id, action, workspace.persona));
      setNotice(`Schedule ${action} applied locally.`);
      setError('');
    } catch (failure) { setError(failure.message); }
  }

  if (view === 'suite') {
    if (!suite) return <div className="content-wrap"><h1>Suite not found</h1><Link to="/hth/tests">Return to test inventory</Link></div>;
    const included = data.tests.filter((item) => item.suiteId === suite.id);
    const runs = data.executions.filter((item) => item.suiteId === suite.id);
    return (
      <div className="content-wrap">
        <Link to="/hth/tests">← Test inventory</Link>
        <Heading title={suite.name} description={`${suite.id} · ${appName(data, suite.applicationId)} · ${suite.approval}`} />
        <Panel title="Suite details">
          <div className="detail-grid">
            <div><strong>Owner</strong><p>{suite.owner}</p></div><div><strong>Frequency</strong><p>{suite.frequency}</p></div><div><strong>Environment</strong><p>{suite.environment}</p></div>
            <div><strong>Test data</strong><p>{suite.data}</p></div><div><strong>Linked release</strong><p>{suite.release}</p></div><div><strong>Automation coverage</strong><p>{included.filter((item) => item.automation === 'Automated').length} of {included.length} tests</p></div>
          </div>
        </Panel>
        <Panel title="Included test cases" className="detail-panel"><div className="operations-list">{included.map((item) => <p key={item.id}>{item.id} · {item.name} · {item.automation}</p>)}</div></Panel>
        <Panel title="Execution history" className="detail-panel"><div className="operations-list">{runs.map((run) => <p key={run.id}><Link to={`/executions/${run.id}`}>{run.id}</Link> · {run.status} · {run.duration}</p>)}</div></Panel>
      </div>
    );
  }

  if (view === 'execution') {
    if (!execution) return <div className="content-wrap"><h1>Execution not found</h1><Link to="/hth/executions">Return to executions</Link></div>;
    const linkedSuite = data.suites.find((item) => item.id === execution.suiteId);
    const results = data.tests.filter((item) => item.suiteId === execution.suiteId);
    return (
      <div className="content-wrap">
        <Link to="/hth/executions">← Executions</Link>
        <Heading title={`Execution ${execution.id}`} description={`${appName(data, execution.applicationId)} · ${execution.status} · ${execution.date}`} />
        <Panel title="Execution details" subtitle="Illustrative results and evidence; external systems are not connected.">
          <div className="detail-grid">
            <div><strong>Test suite</strong><p>{linkedSuite ? <Link to={`/test-suites/${linkedSuite.id}`}>{linkedSuite.name}</Link> : 'Not linked'}</p></div>
            <div><strong>Environment</strong><p>{execution.environment}</p></div><div><strong>Trigger</strong><p>{execution.trigger}</p></div>
            <div><strong>Build</strong><p>{execution.build}</p></div><div><strong>Duration</strong><p>{execution.duration}</p></div><div><strong>Executed by</strong><p>{execution.executor}</p></div>
            <div><strong>Failure reason</strong><p>{execution.failure}</p></div><div><strong>Evidence</strong><p>Sample log reference · no external connection</p></div>
          </div>
        </Panel>
        <Panel title="Test results" className="detail-panel"><div className="table-scroll"><table><thead><tr><th>Test key</th><th>Summary</th><th>Disposition</th><th>Linked story</th></tr></thead><tbody>{results.map((item) => <tr key={item.id}><td>{item.id}</td><td>{item.name}</td><td>{item.automation}</td><td>{item.requirement}</td></tr>)}</tbody></table></div><p className="panel-foot">Individual result statuses are not available in this sample.</p></Panel>
      </div>
    );
  }

  if (view === 'schedules') {
    return (
      <div className="content-wrap">
        <Heading title="Execution schedules" description="Configure local examples. No jobs run and no notifications are sent." />
        {!available && <p role="status" className="scope-note">Storage unavailable; changes last only while this page is open.</p>}
        {!allowed && <p className="scope-note">This persona has view-only access to schedules.</p>}
        <p role="status" className="notice">{notice}</p>
        {error && <p role="alert" className="scope-note">{error}</p>}
        <form className="filter-panel" onSubmit={submitSchedule}>
          <h2>Create a simulated schedule</h2>
          <div className="filter-grid">
            <label>Schedule name<input value={schedule.name} onChange={(event) => setSchedule({ ...schedule, name: event.target.value })} /></label>
            <label>Application<select value={schedule.applicationId} onChange={(event) => { const applicationId = event.target.value; setSchedule({ ...schedule, applicationId, suiteId: data.suites.find((item) => item.applicationId === applicationId)?.id || '' }); }}><option value="">Select application</option>{data.applications.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Test suite<select value={schedule.suiteId} onChange={(event) => setSchedule({ ...schedule, suiteId: event.target.value })}><option value="">Select suite</option>{data.suites.filter((item) => item.applicationId === schedule.applicationId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Environment<input value={schedule.environment} onChange={(event) => setSchedule({ ...schedule, environment: event.target.value })} /></label>
            <label>Frequency<select value={schedule.frequency} onChange={(event) => setSchedule({ ...schedule, frequency: event.target.value })}><option>Daily</option><option>Weekly</option><option>Monthly</option></select></label>
            <label>Start time<input type="time" value={schedule.time} onChange={(event) => setSchedule({ ...schedule, time: event.target.value })} /></label>
            <label>Time zone<input value={schedule.timezone} onChange={(event) => setSchedule({ ...schedule, timezone: event.target.value })} /></label>
          </div>
          <div className="operations-actions"><button className="button primary" disabled={!allowed}>Create schedule</button></div>
        </form>
        <Panel title="Schedules" className="detail-panel"><div className="table-scroll"><table><thead><tr><th>Name</th><th>Application / suite</th><th>Frequency</th><th>Status</th><th>Actions</th></tr></thead><tbody>{data.schedules.map((item) => <tr key={item.id}><td>{item.name}<small>{item.id}</small></td><td>{appName(data, item.applicationId)}<small>{data.suites.find((suiteItem) => suiteItem.id === item.suiteId)?.name}</small></td><td>{item.frequency} · {item.time} {item.timezone}</td><td>{item.status}</td><td><div className="operations-actions">{(item.status === 'Active' ? ['pause', 'disable', 'delete'] : ['resume', 'disable', 'delete']).map((action) => <button key={action} disabled={!allowed} className="text-button" onClick={() => updateSchedule(item.id, action)}>{action}</button>)}</div></td></tr>)}</tbody></table></div></Panel>
      </div>
    );
  }

  if (view === 'tests') {
    const search = params.get('search') || '';
    const disposition = params.get('disposition') || 'All';
    const visible = tests.filter((item) => `${item.name} ${item.id} ${appName(data, item.applicationId)}`.toLowerCase().includes(search.toLowerCase()) && (disposition === 'All' || item.automation === disposition));
    return (
      <div className="content-wrap">
        <Heading title="Test cases inventory" description="Search the linked sample repository across applications and suites." />
        <div className="metric-grid">{[['Active test cases', tests.length], ['Automated', tests.filter((item) => item.automation === 'Automated').length], ['Manual', tests.filter((item) => item.automation === 'Manual').length], ['Applications', apps.length]].map(([label, value]) => <MetricCard key={label} metric={{ label, value: String(value) }} />)}</div>
        <section className="filter-panel" aria-label="Test inventory filters"><h2>Filter test cases</h2><div className="filter-grid">
          <label>Search test cases<input value={search} onChange={(event) => { const next = new URLSearchParams(params); if (event.target.value) next.set('search', event.target.value); else next.delete('search'); setParams(next, { replace: true }); }} /></label>
          <label>Disposition<select value={disposition} onChange={(event) => { const next = new URLSearchParams(params); if (event.target.value === 'All') next.delete('disposition'); else next.set('disposition', event.target.value); setParams(next); }}><option>All</option><option>Automated</option><option>Manual</option></select></label>
        </div></section>
        <Panel title="Test assets" subtitle={`${visible.length} shown`} className="detail-panel"><div className="table-scroll"><table><thead><tr><th>Test case</th><th>Application</th><th>Type</th><th>Disposition</th><th>Owner</th><th>Suite</th><th>Story</th></tr></thead><tbody>{visible.map((item) => <tr key={item.id}><td>{item.name}<small>{item.id}</small></td><td><Link to={`/applications/${item.applicationId}`}>{appName(data, item.applicationId)}</Link></td><td>{item.type}</td><td>{item.automation}</td><td>{item.owner}</td><td><Link to={`/test-suites/${item.suiteId}`}>{data.suites.find((suiteItem) => suiteItem.id === item.suiteId)?.name}</Link></td><td>{item.requirement}</td></tr>)}</tbody></table></div>{visible.length === 0 && <p className="empty-state">No test cases match these filters.</p>}</Panel>
      </div>
    );
  }

  if (view === 'executions') {
    return (
      <div className="content-wrap">
        <Heading title="Test executions" description="Inspect recent simulated execution history and linked evidence." />
        <div className="metric-grid">{['Passed', 'Failed', 'Blocked', 'In Progress'].map((status) => <MetricCard key={status} metric={{ label: status, value: String(executions.filter((item) => item.status === status).length) }} />)}</div>
        <Panel title="Execution queue and history" className="detail-panel" action={<Link to="/hth/schedules">Manage schedules</Link>}><div className="table-scroll"><table><thead><tr><th>Execution</th><th>Application</th><th>Environment</th><th>Status</th><th>Started</th><th>Duration</th></tr></thead><tbody>{executions.map((run) => <tr key={run.id}><td><Link to={`/executions/${run.id}`}>{run.id}</Link></td><td>{appName(data, run.applicationId)}</td><td>{run.environment}</td><td>{run.status}</td><td>{run.date}</td><td>{run.duration}</td></tr>)}</tbody></table></div>{executions.length === 0 && <p className="empty-state">No executions for this segment.</p>}</Panel>
      </div>
    );
  }

  if (view === 'sprint') {
    return (
      <div className="content-wrap">
        <Heading title="In-Sprint quality" description="Illustrative tests linked to stories in the current sample sprint." />
        <div className="metric-grid">{[['Linked stories', tests.length], ['Automated tests', tests.filter((item) => item.automation === 'Automated').length], ['Manual tests', tests.filter((item) => item.automation === 'Manual').length], ['Applications', apps.length]].map(([label, value]) => <MetricCard key={label} metric={{ label, value: String(value) }} />)}</div>
        <Panel title="Story and test coverage" className="detail-panel" subtitle="Counts describe the bundled linked examples, not a live sprint."><div className="operations-list">{apps.map((app) => <p key={app.id}><Link to={`/applications/${app.id}`}>{app.name}</Link> · {tests.filter((item) => item.applicationId === app.id).length} linked stories and test cases</p>)}</div><div className="panel-foot"><Link to="/hth/tests">Explore test cases →</Link></div></Panel>
      </div>
    );
  }

  return (
    <div className="content-wrap">
      <Heading title="HTH Home" description="Intelligent orchestration. Seamless execution. Quality at speed." />
      <div className="metric-grid">{[['Total executions', executions.length], ['Passed', executions.filter((run) => run.status === 'Passed').length], ['Failed', executions.filter((run) => run.status === 'Failed').length], ['Test cases', tests.length]].map(([label, value]) => <MetricCard key={label} metric={{ label, value: String(value) }} />)}</div>
      <div className="overview-grid">
        <Panel title="Recent test executions" subtitle="Linked sample execution records" action={<Link to="/hth/executions">View all</Link>}><div className="operations-list">{executions.map((run) => <p key={run.id}><Link to={`/executions/${run.id}`}>{run.id}</Link> · {appName(data, run.applicationId)} · {run.status}</p>)}</div></Panel>
        <Panel title="Repository summary" subtitle="Sample assets"><div className="operations-list"><p>{tests.filter((item) => item.automation === 'Automated').length} automated · {tests.filter((item) => item.automation === 'Manual').length} manual</p><p><Link to="/hth/tests">Open test inventory →</Link></p><p><Link to="/hth/in-sprint">Explore in-sprint quality →</Link></p><p><Link to="/hth/schedules">View schedules →</Link></p></div></Panel>
      </div>
    </div>
  );
}
Testing.propTypes = { view: PropTypes.oneOf(['home', 'sprint', 'tests', 'executions', 'suite', 'execution', 'schedules']).isRequired };
