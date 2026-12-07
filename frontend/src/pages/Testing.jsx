/** Render linked HTH, test inventory, execution and schedule workspaces. */
import { useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import PropTypes from 'prop-types';
import { useWorkspace } from '../context/WorkspaceContext';
import { canSaveAction } from '../data/store';
import { addSchedule, changeSchedule, getAssetHistory, importAssets, useOperations } from '../data/testing';
import {
  createSuite,
  getApplication,
  getApplications,
  getQuality,
  saveSchedule,
  saveAsset,
  assetAction,
  getTestingDetail,
} from '../data/api';
import { MetricCard, Panel } from '../components/Primitives';
import ExecutionResults from './ExecutionResults';

/** Describe a linked application for display. */
function appName(data, id) {
  return data.applications.find((item) => item.id === id)?.name || 'Unknown application';
}

/** Lay out a compact heading for each operational view. */
function Heading({ title, description }) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">HUMANA TEST HARNESS · SIMULATED</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
    </div>
  );
}
Heading.propTypes = {
  title: PropTypes.string.isRequired,
  description: PropTypes.string.isRequired,
};

/** Display HTH workspaces and linked details using the same local snapshot. */
export default function Testing({ view }) {
  const { suiteId, executionId } = useParams();
  const { workspace } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [detail, setDetail] = useState(null);
  const scope = params.get('applicationId') || '';
  const {
    data: loadedData,
    loading,
    error: loadError,
    refresh,
  } = useOperations(true, scope || ((suiteId || executionId) ? detail?.applicationId : '') || '');
  const [applicationPage, setApplicationPage] = useState({ items: [], total: 0 });
  const [applicationOffset, setApplicationOffset] = useState(0);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [applicationError, setApplicationError] = useState('');
  const [suiteForm, setSuiteForm] = useState({
    name: '',
    applicationId: '',
    owner: '',
    frequency: 'Weekly',
    environment: 'QA',
    data: 'Not specified',
    releaseId: '',
  });
  const [releasePage, setReleasePage] = useState({ items: [], total: 0 });
  const [releaseOffset, setReleaseOffset] = useState(0);
  const [releaseLoading, setReleaseLoading] = useState(false);
  const [releaseError, setReleaseError] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [schedule, setSchedule] = useState({
    name: '',
    applicationId: '',
    suiteId: '',
    environment: 'QA',
    frequency: 'Weekly',
    time: '08:00',
    timezone: 'America/New_York',
  });
  const [editing, setEditing] = useState(null);
  const [asset, setAsset] = useState({
    name: '',
    applicationId: '',
    suiteId: '',
    type: 'Functional',
    automation: 'Manual',
    owner: '',
    priority: 'Medium',
    requirement: '',
  });
  const [editingAsset, setEditingAsset] = useState(null);
  const [importFile, setImportFile] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [history, setHistory] = useState(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const historyRequest = useRef(0);
  const [saving, setSaving] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  useEffect(() => {
    if (view !== 'tests' && view !== 'schedules') return undefined;
    let active = true;
    setApplicationError('');
    getApplications(100, applicationOffset)
      .then((page) => {
        if (active) setApplicationPage(page);
      })
      .catch((failure) => {
        if (active) setApplicationError(failure.message);
      });
    return () => {
      active = false;
    };
  }, [view, applicationOffset]);
  useEffect(() => {
    const applicationId = scope || (view === 'suite' ? detail?.applicationId : '');
    if (!applicationId || !['tests', 'schedules', 'suite'].includes(view)) return undefined;
    let active = true;
    getApplication(applicationId)
      .then((record) => {
        if (active) setSelectedApplication(record);
      })
      .catch((failure) => {
        if (active) setApplicationError(failure.message);
      });
    if (scope) {
      if (suiteForm.applicationId !== scope) setReleaseOffset(0);
      setSuiteForm((previous) =>
        previous.applicationId === scope
          ? previous
          : { ...previous, applicationId: scope, releaseId: '' },
      );
      setAsset((previous) => ({ ...previous, applicationId: scope, suiteId: '' }));
      setSchedule((previous) => ({ ...previous, applicationId: scope, suiteId: '' }));
    }
    return () => {
      active = false;
    };
  }, [scope, view, detail?.applicationId]);
  useEffect(() => {
    if (view !== 'tests' || !suiteForm.applicationId) {
      setReleasePage({ items: [], total: 0 });
      setReleaseLoading(false);
      setReleaseError('');
      return undefined;
    }
    let active = true;
    setReleaseLoading(true);
    setReleaseError('');
    getQuality('releases', {
      applicationId: suiteForm.applicationId,
      offset: String(releaseOffset),
    })
      .then((page) => {
        if (active) setReleasePage(page);
      })
      .catch((failure) => {
        if (active) {
          setReleasePage({ items: [], total: 0 });
          setReleaseError(failure.message);
        }
      })
      .finally(() => {
        if (active) setReleaseLoading(false);
      });
    return () => {
      active = false;
    };
  }, [view, suiteForm.applicationId, releaseOffset]);
  useEffect(() => {
    const id = suiteId || executionId;
    if (!id) return undefined;
    let active = true;
    setDetail(null);
    setDetailError('');
    setDetailLoading(true);
    getTestingDetail(suiteId ? 'test-suites' : 'executions', id)
      .then((record) => {
        if (active) setDetail(record);
      })
      .catch((failure) => {
        if (active) setDetailError(failure.message);
      })
      .finally(() => {
        if (active) setDetailLoading(false);
      });
    return () => {
      active = false;
    };
  }, [suiteId, executionId]);
  const data = {
    ...loadedData,
    applications: [
      ...loadedData.applications,
      ...applicationPage.items,
      ...(selectedApplication ? [selectedApplication] : []),
    ].filter((item, index, all) => all.findIndex((other) => other.id === item.id) === index),
  };
  const allowed = canSaveAction(workspace.persona);
  const apps = data.applications.filter(
    (app) => workspace.segment === 'All segments' || app.segment === workspace.segment,
  );
  const appIds = new Set(apps.map((app) => app.id));
  const tests = data.tests.filter((item) => appIds.has(item.applicationId));
  const executions = data.executions.filter((item) => appIds.has(item.applicationId));
  const suite = suiteId && detail?.id === suiteId ? detail : null;
  const execution = executionId && detail?.id === executionId ? detail : null;

  /** Scope testing lists to a selected application, including beyond the first page. */
  function selectScope(id) {
    setSelectedApplication(applicationPage.items.find((item) => item.id === id) || null);
    const next = new URLSearchParams(params);
    if (id) next.set('applicationId', id);
    else next.delete('applicationId');
    setParams(next);
    setSuiteForm((previous) => ({ ...previous, applicationId: id, releaseId: '' }));
    setReleaseOffset(0);
    setAsset((previous) => ({ ...previous, applicationId: id, suiteId: '' }));
    setSchedule((previous) => ({ ...previous, applicationId: id, suiteId: '' }));
  }

  /** Create a persisted draft suite for the selected application. */
  async function submitSuite(event) {
    event.preventDefault();
    if (!allowed || saving) return;
    setSaving(true);
    try {
      const saved = await createSuite({ ...suiteForm, releaseId: suiteForm.releaseId || null });
      setSuiteForm((previous) => ({ ...previous, name: '' }));
      setError('');
      setNotice(`Suite ${saved.name} saved as a draft.`);
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  /** Create a schedule without connecting to an execution service. */
  async function submitSchedule(event) {
    event.preventDefault();
    if (!allowed || saving) return;
    setSaving(true);
    try {
      const payload = { ...schedule, owner: schedule.owner || workspace.persona };
      if (editing) await saveSchedule(payload, editing);
      else await addSchedule(payload);
      setSchedule({ ...schedule, name: '' });
      setEditing(null);
      setError('');
      setNotice('Schedule saved to MongoDB; no jobs run or notifications are sent.');
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  /** Apply an authorized schedule action. */
  async function updateSchedule(id, action) {
    if (!allowed || saving) return;
    setSaving(true);
    try {
      await changeSchedule(id, action);
      setNotice(`Schedule ${action} saved.`);
      setError('');
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  /** Save a draft test asset through the API. */
  async function submitAsset(event) {
    event.preventDefault();
    if (!allowed || saving) return;
    setSaving(true);
    try {
      await saveAsset(asset, editingAsset);
      setAsset({
        name: '',
        applicationId: '',
        suiteId: '',
        type: 'Functional',
        automation: 'Manual',
        owner: '',
        priority: 'Medium',
        requirement: '',
      });
      setEditingAsset(null);
      setError('');
      setNotice('Test asset saved as a draft.');
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  /** Apply an asset lifecycle action. */
  async function updateAsset(id, action) {
    if (!allowed || saving) return;
    setSaving(true);
    try {
      await assetAction(id, action);
      setError('');
      setNotice(`Test asset ${action} saved.`);
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  /** Submit a selected file; the server validates every imported entry. */
  async function submitImport(event) {
    event.preventDefault();
    if (!allowed || saving || !importFile) return;
    const extension = importFile.name.split('.').pop().toLowerCase();
    if (!['json', 'csv'].includes(extension) || importFile.size > 1000000) {
      setError('Choose a JSON or CSV file of at most 1 MB.');
      return;
    }
    setSaving(true);
    setError('');
    setImportResult(null);
    try {
      const result = await importAssets(extension, await importFile.text());
      setImportResult(result);
      refresh();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  /** Load retained snapshots for the selected asset. */
  async function showHistory(item) {
    const request = ++historyRequest.current;
    setHistory({ name: item.name, items: [] });
    setHistoryLoading(true);
    setError('');
    try {
      const result = await getAssetHistory(item.id);
      if (request === historyRequest.current) setHistory({ name: item.name, ...result });
    } catch (failure) {
      if (request === historyRequest.current) {
        setHistory(null);
        setError(failure.message);
      }
    } finally {
      if (request === historyRequest.current) setHistoryLoading(false);
    }
  }

  if (loading)
    return (
      <div className="content-wrap">
        <p role="status">Loading testing records…</p>
      </div>
    );
  if (loadError)
    return (
      <div className="content-wrap">
        <p role="alert">{loadError}</p>
        <button className="button secondary" onClick={refresh}>
          Retry
        </button>
      </div>
    );
  if ((suiteId || executionId) && detailLoading)
    return (
      <div className="content-wrap">
        <p role="status">Loading detail…</p>
      </div>
    );
  if ((suiteId || executionId) && detailError)
    return (
      <div className="content-wrap">
        <p role="alert">{detailError}</p>
        <Link to="/hth/tests">Return to test inventory</Link>
      </div>
    );

  if (view === 'suite') {
    if (!suite)
      return (
        <div className="content-wrap">
          <h1>Suite not found</h1>
          <Link to="/hth/tests">Return to test inventory</Link>
        </div>
      );
    const included = data.tests.filter((item) => item.suiteId === suite.id);
    const runs = data.executions.filter((item) => item.suiteId === suite.id);
    return (
      <div className="content-wrap">
        <Link to="/hth/tests">← Test inventory</Link>
        <Heading
          title={suite.name}
          description={`${suite.id} · ${appName(data, suite.applicationId)} · ${suite.approval}`}
        />
        <Panel title="Suite details">
          <div className="detail-grid">
            <div>
              <strong>Owner</strong>
              <p>{suite.owner}</p>
            </div>
            <div>
              <strong>Frequency</strong>
              <p>{suite.frequency}</p>
            </div>
            <div>
              <strong>Environment</strong>
              <p>{suite.environment}</p>
            </div>
            <div>
              <strong>Test data</strong>
              <p>{suite.data}</p>
            </div>
            <div>
              <strong>Linked release</strong>
              <p>
                {suite.releaseId ? (
                  <Link to={`/releases/${encodeURIComponent(suite.releaseId)}`}>
                    {suite.release || suite.releaseId} · {suite.releaseId}
                  </Link>
                ) : suite.release && suite.release !== 'Not linked' ? (
                  `${suite.release} (legacy label, unverified)`
                ) : (
                  'Not linked'
                )}
              </p>
            </div>
            <div>
              <strong>Automation coverage</strong>
              <p>
                {included.filter((item) => item.automation === 'Automated').length} of{' '}
                {included.length} tests
              </p>
            </div>
          </div>
        </Panel>
        <Panel title="Included test cases" className="detail-panel">
          <div className="operations-list">
            {included.map((item) => (
              <p key={item.id}>
                {item.id} · {item.name} · {item.automation}
              </p>
            ))}
          </div>
        </Panel>
        <Panel title="Execution history" className="detail-panel">
          <div className="operations-list">
            {runs.map((run) => (
              <p key={run.id}>
                <Link to={`/executions/${run.id}`}>{run.id}</Link> · {run.status} · {run.duration}
              </p>
            ))}
          </div>
        </Panel>
      </div>
    );
  }

  if (view === 'execution') {
    if (!execution)
      return (
        <div className="content-wrap">
          <h1>Execution not found</h1>
          <Link to="/hth/executions">Return to executions</Link>
        </div>
      );
    const linkedSuite = data.suites.find((item) => item.id === execution.suiteId);

    return (
      <div className="content-wrap">
        <Link to="/hth/executions">← Executions</Link>
        <Heading
          title={`Execution ${execution.id}`}
          description={`${appName(data, execution.applicationId)} · ${execution.status} · ${execution.date}`}
        />
        <Panel
          title="Execution details"
          subtitle="Illustrative results and evidence; external systems are not connected."
        >
          <div className="detail-grid">
            <div>
              <strong>Test suite</strong>
              <p>
                {linkedSuite ? (
                  <Link to={`/test-suites/${linkedSuite.id}`}>{linkedSuite.name}</Link>
                ) : execution.suiteId ? (
                  <Link to={`/test-suites/${encodeURIComponent(execution.suiteId)}`}>{execution.suiteId}</Link>
                ) : (
                  'Not linked'
                )}
              </p>
            </div>
            <div>
              <strong>Application</strong>
              <p><Link to={`/applications/${encodeURIComponent(execution.applicationId)}`}>{appName(data, execution.applicationId)}</Link></p>
            </div>
            <div>
              <strong>Environment</strong>
              <p>{execution.environment}</p>
            </div>
            <div>
              <strong>Trigger</strong>
              <p>{execution.trigger}</p>
            </div>
            <div>
              <strong>Build</strong>
              <p>{execution.build}</p>
            </div>
            <div>
              <strong>Duration</strong>
              <p>{execution.duration}</p>
            </div>
            <div>
              <strong>Executed by</strong>
              <p>{execution.executor}</p>
            </div>
            <div>
              <strong>Failure reason</strong>
              <p>{execution.failure}</p>
            </div>

          </div>
        </Panel>
        <ExecutionResults executionId={execution.id} />
      </div>
    );
  }

  if (view === 'schedules') {
    return (
      <div className="content-wrap">
        <Heading
          title="Execution schedules"
          description="Stored demo schedules. No jobs run and no notifications are sent."
        />
        <section className="filter-panel" aria-label="Testing application selection">
          <label>
            Testing application scope
            <select aria-label="Testing application scope" value={scope} onChange={(event) => selectScope(event.target.value)}>
              <option value="">All applications</option>
              {selectedApplication &&
                !applicationPage.items.some((item) => item.id === selectedApplication.id) && (
                  <option key={selectedApplication.id} value={selectedApplication.id}>
                    {selectedApplication.name}
                  </option>
                )}
              {applicationPage.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="operations-actions">
            <button
              type="button"
              disabled={applicationOffset === 0}
              onClick={() => setApplicationOffset(Math.max(0, applicationOffset - 100))}
            >
              Previous applications
            </button>
            <span>
              Applications {applicationOffset + 1}–
              {Math.min(applicationOffset + 100, applicationPage.total)} of {applicationPage.total}
            </span>
            <button
              type="button"
              disabled={applicationOffset + 100 >= applicationPage.total}
              onClick={() => setApplicationOffset(applicationOffset + 100)}
            >
              Next applications
            </button>
          </div>
          {applicationError && <p role="alert">{applicationError}</p>}
        </section>
        {data.truncated && (
          <p className="scope-note">Showing the first 100 records per collection.</p>
        )}
        {!allowed && <p className="scope-note">This persona has view-only access to schedules.</p>}
        <p role="status" className="notice">
          {notice}
        </p>
        {error && (
          <p role="alert" className="scope-note">
            {error}
          </p>
        )}
        <form className="filter-panel" onSubmit={submitSchedule}>
          <h2>{editing ? 'Edit schedule' : 'Create a simulated schedule'}</h2>
          <div className="filter-grid">
            <label>
              Schedule name
              <input
                value={schedule.name}
                onChange={(event) => setSchedule({ ...schedule, name: event.target.value })}
              />
            </label>
            <label>
              Application
              <select
                aria-label="Application"
                value={schedule.applicationId}
                onChange={(event) => {
                  const applicationId = event.target.value;
                  setSchedule({
                    ...schedule,
                    applicationId,
                    suiteId:
                      data.suites.find((item) => item.applicationId === applicationId)?.id || '',
                  });
                }}
              >
                <option value="">Select application</option>
                {data.applications.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Test suite
              <select
                aria-label="Test suite"
                value={schedule.suiteId}
                onChange={(event) => setSchedule({ ...schedule, suiteId: event.target.value })}
              >
                <option value="">Select suite</option>
                {data.suites
                  .filter((item) => item.applicationId === schedule.applicationId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Environment
              <input
                value={schedule.environment}
                onChange={(event) => setSchedule({ ...schedule, environment: event.target.value })}
              />
            </label>
            <label>
              Frequency
              <select
                value={schedule.frequency}
                onChange={(event) => setSchedule({ ...schedule, frequency: event.target.value })}
              >
                <option>Daily</option>
                <option>Weekly</option>
                <option>Monthly</option>
              </select>
            </label>
            <label>
              Start time
              <input
                type="time"
                value={schedule.time}
                onChange={(event) => setSchedule({ ...schedule, time: event.target.value })}
              />
            </label>
            <label>
              Time zone
              <input
                value={schedule.timezone}
                onChange={(event) => setSchedule({ ...schedule, timezone: event.target.value })}
              />
            </label>
          </div>
          <div className="operations-actions">
            <button className="button primary" disabled={!allowed || saving}>
              {editing ? 'Save schedule' : 'Create schedule'}
            </button>
            {editing && (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setEditing(null);
                  setSchedule({ ...schedule, name: '' });
                }}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
        <Panel title="Schedules" className="detail-panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Application / suite</th>
                  <th>Frequency</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.schedules.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.name}
                      <small>{item.id}</small>
                    </td>
                    <td>
                      {appName(data, item.applicationId)}
                      <small>
                        {data.suites.find((suiteItem) => suiteItem.id === item.suiteId) && (
                          <Link to={`/test-suites/${encodeURIComponent(item.suiteId)}`}>
                            {data.suites.find((suiteItem) => suiteItem.id === item.suiteId).name}
                          </Link>
                        )}
                      </small>
                    </td>
                    <td>
                      {item.frequency} · {item.time} {item.timezone}
                    </td>
                    <td>{item.status}</td>
                    <td>
                      <div className="operations-actions">
                        <button
                          type="button"
                          disabled={!allowed || saving}
                          className="text-button"
                          onClick={() => {
                            setEditing(item.id);
                            setSchedule({
                              name: item.name,
                              applicationId: item.applicationId,
                              suiteId: item.suiteId,
                              environment: item.environment,
                              frequency: item.frequency,
                              time: item.time,
                              timezone: item.timezone,
                              owner: item.owner,
                            });
                          }}
                        >
                          edit
                        </button>
                        {(item.status === 'Active'
                          ? ['pause', 'disable', 'delete']
                          : ['resume', 'disable', 'delete']
                        ).map((action) => (
                          <button
                            key={action}
                            disabled={!allowed || saving}
                            className="text-button"
                            onClick={() => updateSchedule(item.id, action)}
                          >
                            {action}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    );
  }

  if (view === 'tests') {
    const search = params.get('search') || '';
    const disposition = params.get('disposition') || 'All';
    const visible = tests.filter(
      (item) =>
        `${item.name} ${item.id} ${appName(data, item.applicationId)}`
          .toLowerCase()
          .includes(search.toLowerCase()) &&
        (disposition === 'All' || item.automation === disposition),
    );
    return (
      <div className="content-wrap">
        <Heading
          title="Test cases inventory"
          description="Search persisted fictional assets across applications and suites."
        />
        <section className="filter-panel" aria-label="Testing application selection">
          <label>
            Testing application scope
            <select aria-label="Testing application scope" value={scope} onChange={(event) => selectScope(event.target.value)}>
              <option value="">All applications</option>
              {selectedApplication &&
                !applicationPage.items.some((item) => item.id === selectedApplication.id) && (
                  <option key={selectedApplication.id} value={selectedApplication.id}>
                    {selectedApplication.name}
                  </option>
                )}
              {applicationPage.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <div className="operations-actions">
            <button
              type="button"
              disabled={applicationOffset === 0}
              onClick={() => setApplicationOffset(Math.max(0, applicationOffset - 100))}
            >
              Previous applications
            </button>
            <span>
              Applications {applicationOffset + 1}–
              {Math.min(applicationOffset + 100, applicationPage.total)} of {applicationPage.total}
            </span>
            <button
              type="button"
              disabled={applicationOffset + 100 >= applicationPage.total}
              onClick={() => setApplicationOffset(applicationOffset + 100)}
            >
              Next applications
            </button>
          </div>
          {applicationError && <p role="alert">{applicationError}</p>}
        </section>
        {data.truncated && (
          <p className="scope-note">Showing the first 100 records per collection.</p>
        )}
        {!allowed && (
          <p className="scope-note">
            This mock persona has view-only controls; it is not security.
          </p>
        )}
        <p role="status" className="notice">
          {notice}
        </p>
        {error && <p role="alert">{error}</p>}
        <p>
          <Link to={`/hth/schedules${scope ? `?applicationId=${encodeURIComponent(scope)}` : ''}`}>
            Manage schedules for this scope →
          </Link>
        </p>
        <form className="filter-panel" onSubmit={submitSuite}>
          <h2>Create test suite</h2>
          <p>
            Select the application in Testing application scope first. Mock persona controls are not
            security.
          </p>
          <div className="filter-grid">
            <label>
              Suite name
              <input
                required
                maxLength={120}
                value={suiteForm.name}
                onChange={(event) => setSuiteForm({ ...suiteForm, name: event.target.value })}
              />
            </label>
            <label>
              Suite application
              <select
                required
                value={suiteForm.applicationId}
                onChange={(event) => selectScope(event.target.value)}
              >
                <option value="">Select application</option>
                {applicationPage.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
                {selectedApplication &&
                  !applicationPage.items.some((item) => item.id === selectedApplication.id) && (
                    <option key={selectedApplication.id} value={selectedApplication.id}>
                      {selectedApplication.name}
                    </option>
                  )}
              </select>
            </label>
            <label>
              Suite owner
              <input
                required
                maxLength={100}
                value={suiteForm.owner}
                onChange={(event) => setSuiteForm({ ...suiteForm, owner: event.target.value })}
              />
            </label>
            <label>
              Suite frequency
              <select
                value={suiteForm.frequency}
                onChange={(event) => setSuiteForm({ ...suiteForm, frequency: event.target.value })}
              >
                <option>Daily</option>
                <option>Weekly</option>
                <option>Monthly</option>
              </select>
            </label>
            <label>
              Suite environment
              <input
                required
                maxLength={80}
                value={suiteForm.environment}
                onChange={(event) =>
                  setSuiteForm({ ...suiteForm, environment: event.target.value })
                }
              />
            </label>
            <label>
              Suite test data
              <input
                required
                maxLength={120}
                value={suiteForm.data}
                onChange={(event) => setSuiteForm({ ...suiteForm, data: event.target.value })}
              />
            </label>
            <label>
              Suite linked release
              <select
                value={suiteForm.releaseId}
                disabled={!suiteForm.applicationId || releaseLoading}
                onChange={(event) => setSuiteForm({ ...suiteForm, releaseId: event.target.value })}
              >
                <option value="">Not linked</option>
                {releasePage.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.id}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {releaseLoading && <p role="status">Loading releases…</p>}
          {releaseError && (
            <p role="alert">
              Could not load releases: {releaseError}. An unlinked suite can still be created.
            </p>
          )}
          {suiteForm.applicationId && !releaseLoading && !releaseError && (
            <div className="operations-actions">
              <button
                type="button"
                disabled={releaseOffset === 0}
                onClick={() => {
                  setReleaseOffset(Math.max(0, releaseOffset - 100));
                  setSuiteForm((previous) => ({ ...previous, releaseId: '' }));
                }}
              >
                Previous releases
              </button>
              <span>
                Releases {releasePage.total ? releaseOffset + 1 : 0}–
                {Math.min(releaseOffset + 100, releasePage.total)} of {releasePage.total}
              </span>
              <button
                type="button"
                disabled={releaseOffset + 100 >= releasePage.total}
                onClick={() => {
                  setReleaseOffset(releaseOffset + 100);
                  setSuiteForm((previous) => ({ ...previous, releaseId: '' }));
                }}
              >
                Next releases
              </button>
            </div>
          )}
          <button
            className="button primary"
            disabled={!allowed || saving || (releaseLoading && Boolean(suiteForm.releaseId))}
          >
            Create test suite
          </button>
        </form>
        {scope && (
          <Panel title="Suites for selected application" className="detail-panel">
            <div className="operations-list">
              {data.suites.map((item) => (
                <p key={item.id}>
                  <Link to={`/test-suites/${item.id}`}>{item.name}</Link> · {item.approval}
                </p>
              ))}
              {data.suites.length === 0 && <p>No suites linked yet.</p>}
            </div>
          </Panel>
        )}
        <form className="filter-panel" onSubmit={submitImport}>
          <h2>Import test assets</h2>
          <p>JSON array or CSV with headers: name, applicationId, suiteId, type, automation, owner, priority, requirement. Maximum 200 entries and 1 MB. Existing names are never overwritten.</p>
          <label>
            Import file
            <input type="file" accept=".json,.csv,application/json,text/csv" disabled={!allowed || saving} onChange={(event) => { setImportFile(event.target.files[0] || null); setImportResult(null); }} />
          </label>
          <button className="button primary" disabled={!allowed || saving || !importFile}>Import test assets</button>
          {saving && <p role="status">Saving…</p>}
          {importResult && (
            <div aria-live="polite">
              <p>{importResult.created} of {importResult.results.length} entries imported.</p>
              <ul>
                {importResult.results.map((result) => <li key={result.entry}>Entry {result.entry}: {result.status} — {result.name || result.message}</li>)}
              </ul>
            </div>
          )}
        </form>
        {history && (
          <Panel title={`Version history: ${history.name}`} className="detail-panel">
            <p>Latest 50 versions at most. Demo actor is not authenticated; baseline dates are unknown.</p>
            {historyLoading ? <p role="status">Loading history…</p> : (
              <ol>
                {history.items.map((entry) => (
                  <li key={entry.version}>
                    <strong>Version {entry.version} · {entry.action}</strong> · {entry.at || 'Date unknown'} · {entry.actor}
                    <dl>
                      {Object.entries(entry.snapshot).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value ?? 'Not recorded'}</dd></div>)}
                    </dl>
                  </li>
                ))}
              </ol>
            )}
            <button type="button" onClick={() => { historyRequest.current += 1; setHistory(null); }}>Close history</button>
          </Panel>
        )}
        <form className="filter-panel" onSubmit={submitAsset}>
          <h2>{editingAsset ? 'Edit test asset' : 'Create test asset'}</h2>
          <div className="filter-grid">
            <label>
              Test name
              <input
                required
                value={asset.name}
                onChange={(event) => setAsset({ ...asset, name: event.target.value })}
              />
            </label>
            <label>
              Asset application
              <select
                required
                value={asset.applicationId}
                onChange={(event) =>
                  setAsset({ ...asset, applicationId: event.target.value, suiteId: '' })
                }
              >
                <option value="">Select application</option>
                {data.applications.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Asset suite
              <select
                required
                value={asset.suiteId}
                onChange={(event) => setAsset({ ...asset, suiteId: event.target.value })}
              >
                <option value="">Select suite</option>
                {data.suites
                  .filter((item) => item.applicationId === asset.applicationId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Test type
              <input
                required
                value={asset.type}
                onChange={(event) => setAsset({ ...asset, type: event.target.value })}
              />
            </label>
            <label>
              Automation
              <select
                value={asset.automation}
                onChange={(event) => setAsset({ ...asset, automation: event.target.value })}
              >
                <option>Manual</option>
                <option>Automated</option>
                <option>Not Required</option>
                <option>Not Feasible</option>
              </select>
            </label>
            <label>
              Test owner
              <input
                required
                value={asset.owner}
                onChange={(event) => setAsset({ ...asset, owner: event.target.value })}
              />
            </label>
            <label>
              Priority
              <select
                value={asset.priority}
                onChange={(event) => setAsset({ ...asset, priority: event.target.value })}
              >
                <option>High</option>
                <option>Medium</option>
                <option>Low</option>
              </select>
            </label>
            <label>
              Linked story
              <input
                required
                value={asset.requirement}
                onChange={(event) => setAsset({ ...asset, requirement: event.target.value })}
              />
            </label>
          </div>
          <div className="operations-actions">
            <button className="button primary" disabled={!allowed || saving}>
              {editingAsset ? 'Save test asset' : 'Create test asset'}
            </button>
            {editingAsset && (
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  setEditingAsset(null);
                  setAsset({
                    name: '',
                    applicationId: '',
                    suiteId: '',
                    type: 'Functional',
                    automation: 'Manual',
                    owner: '',
                    priority: 'Medium',
                    requirement: '',
                  });
                }}
              >
                Cancel edit
              </button>
            )}
          </div>
        </form>
        <div className="metric-grid">
          {[
            ['Active test cases', tests.length],
            ['Automated', tests.filter((item) => item.automation === 'Automated').length],
            ['Manual', tests.filter((item) => item.automation === 'Manual').length],
            ['Applications', apps.length],
          ].map(([label, value]) => (
            <MetricCard key={label} metric={{ label, value: String(value) }} />
          ))}
        </div>
        <section className="filter-panel" aria-label="Test inventory filters">
          <h2>Filter test cases</h2>
          <div className="filter-grid">
            <label>
              Search test cases
              <input
                value={search}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  if (event.target.value) next.set('search', event.target.value);
                  else next.delete('search');
                  setParams(next, { replace: true });
                }}
              />
            </label>
            <label>
              Disposition
              <select
                value={disposition}
                onChange={(event) => {
                  const next = new URLSearchParams(params);
                  if (event.target.value === 'All') next.delete('disposition');
                  else next.set('disposition', event.target.value);
                  setParams(next);
                }}
              >
                <option>All</option>
                <option>Automated</option>
                <option>Manual</option>
              </select>
            </label>
          </div>
        </section>
        <Panel title="Test assets" subtitle={`${visible.length} shown`} className="detail-panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Test case</th>
                  <th>Application</th>
                  <th>Type</th>
                  <th>Disposition</th>
                  <th>Owner</th>
                  <th>Suite</th>
                  <th>Story</th>
                  <th>Status / approval</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.name}
                      <small>{item.id}</small>
                    </td>
                    <td>
                      <Link to={`/applications/${item.applicationId}`}>
                        {appName(data, item.applicationId)}
                      </Link>
                    </td>
                    <td>{item.type}</td>
                    <td>{item.automation}</td>
                    <td>{item.owner}</td>
                    <td>
                      <Link to={`/test-suites/${item.suiteId}`}>
                        {data.suites.find((suiteItem) => suiteItem.id === item.suiteId)?.name}
                      </Link>
                    </td>
                    <td>{item.requirement}</td>
                    <td>
                      {item.status} / {item.approval}
                    </td>
                    <td>
                      <div className="operations-actions">
                        <button type="button" className="text-button" onClick={() => showHistory(item)} aria-label={`Version history for ${item.name}`}>history</button>
                        <button
                          className="text-button"
                          disabled={!allowed || saving || item.status === 'Retired'}
                          onClick={() => {
                            setEditingAsset(item.id);
                            setAsset(
                              Object.fromEntries(
                                [
                                  'name',
                                  'applicationId',
                                  'suiteId',
                                  'type',
                                  'automation',
                                  'owner',
                                  'priority',
                                  'requirement',
                                ].map((key) => [key, item[key]]),
                              ),
                            );
                          }}
                        >
                          edit
                        </button>
                        {['approve', 'clone', 'retire'].map((action) => (
                          <button
                            key={action}
                            className="text-button"
                            disabled={
                              !allowed ||
                              saving ||
                              (item.status === 'Retired' && action !== 'clone')
                            }
                            onClick={() => updateAsset(item.id, action)}
                          >
                            {action}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length === 0 && (
            <p className="empty-state">No test cases match these filters.</p>
          )}
        </Panel>
      </div>
    );
  }

  if (view === 'executions') {
    return (
      <div className="content-wrap">
        <Heading
          title="Test executions"
          description="Inspect recent simulated execution history and linked evidence."
        />
        <div className="metric-grid">
          {['Passed', 'Failed', 'Blocked', 'In Progress'].map((status) => (
            <MetricCard
              key={status}
              metric={{
                label: status,
                value: String(executions.filter((item) => item.status === status).length),
              }}
            />
          ))}
        </div>
        <Panel
          title="Execution queue and history"
          className="detail-panel"
          action={<Link to="/hth/schedules">Manage schedules</Link>}
        >
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Execution</th>
                  <th>Application</th>
                  <th>Environment</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th>Duration</th>
                </tr>
              </thead>
              <tbody>
                {executions.map((run) => (
                  <tr key={run.id}>
                    <td>
                      <Link to={`/executions/${run.id}`}>{run.id}</Link>
                    </td>
                    <td>{appName(data, run.applicationId)}</td>
                    <td>{run.environment}</td>
                    <td>{run.status}</td>
                    <td>{run.date}</td>
                    <td>{run.duration}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {executions.length === 0 && (
            <p className="empty-state">No executions for this segment.</p>
          )}
        </Panel>
      </div>
    );
  }

  return (
    <div className="content-wrap">
      <Heading
        title="HTH Home"
        description="Intelligent orchestration. Seamless execution. Quality at speed."
      />
      <div className="metric-grid">
        {[
          ['Total executions', executions.length],
          ['Passed', executions.filter((run) => run.status === 'Passed').length],
          ['Failed', executions.filter((run) => run.status === 'Failed').length],
          ['Test cases', tests.length],
        ].map(([label, value]) => (
          <MetricCard key={label} metric={{ label, value: String(value) }} />
        ))}
      </div>
      <div className="overview-grid">
        <Panel
          title="Recent test executions"
          subtitle="Linked sample execution records"
          action={<Link to="/hth/executions">View all</Link>}
        >
          <div className="operations-list">
            {executions.map((run) => (
              <p key={run.id}>
                <Link to={`/executions/${run.id}`}>{run.id}</Link> ·{' '}
                {appName(data, run.applicationId)} · {run.status}
              </p>
            ))}
          </div>
        </Panel>
        <Panel title="Repository summary" subtitle="Sample assets">
          <div className="operations-list">
            <p>
              {tests.filter((item) => item.automation === 'Automated').length} automated ·{' '}
              {tests.filter((item) => item.automation === 'Manual').length} manual
            </p>
            <p>
              <Link to="/hth/tests">Open test inventory →</Link>
            </p>
            <p>
              <Link to="/hth/in-sprint">Explore in-sprint quality →</Link>
            </p>
            <p>
              <Link to="/hth/schedules">View schedules →</Link>
            </p>
            <p>
              <Link to="/eqe-log">View EQE Log →</Link>
            </p>
          </div>
        </Panel>
      </div>
    </div>
  );
}
Testing.propTypes = {
  view: PropTypes.oneOf([
    'home',
    'tests',
    'executions',
    'suite',
    'execution',
    'schedules',
  ]).isRequired,
};
