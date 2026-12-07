/** Browse fictional environment inventory and record demo assessments. */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { assessEnvironment, getEnvironments, reserveEnvironment } from '../data/api';
import { useWorkspace } from '../context/WorkspaceContext';
import { canSaveAction } from '../data/store';

/** Display a filtered inventory with self-declared demo actions. */
export default function Environments() {
  const { workspace } = useWorkspace();
  const canEdit = canSaveAction(workspace.persona);
  const [params, setParams] = useSearchParams();
  const applicationId = params.get('applicationId') || '';
  const requestedEnvironment = params.get('environmentId') || '';
  const availability = params.get('availability') || '';
  const readiness = params.get('readiness') || '';
  const rawOffset = params.get('offset') || '0';
  const offset = /^\d+$/.test(rawOffset) && Number(rawOffset) <= 2147483647 ? Number(rawOffset) : 0;
  const [result, setResult] = useState(null);
  const [selected, setSelected] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [actor, setActor] = useState('Demo User');
  const [purpose, setPurpose] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [assessment, setAssessment] = useState({
    availability: 'Available',
    health: 'Healthy',
    dataRefreshStatus: 'Ready',
    readiness: 'Ready',
    note: '',
  });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setResult(null);
    const filters = { limit: '10', offset: String(offset) };
    if (applicationId) filters.applicationId = applicationId;
    if (availability) filters.availability = availability;
    if (readiness) filters.readiness = readiness;
    getEnvironments(filters)
      .then((data) => {
        if (active) {
          setResult(data);
          setSelected((current) =>
            data.items.some((item) => item.id === requestedEnvironment) ? requestedEnvironment :
              data.items.some((item) => item.id === current) ? current : data.items[0]?.id || '',
          );
        }
      })
      .catch((failure) => {
        if (active) setError(failure.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [applicationId, requestedEnvironment, availability, readiness, offset, retry]);

  const environment = result?.items.find((item) => item.id === selected);

  /** Update shareable selection or pagination, resetting pages only for inventory filters. */
  function filter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'offset' && key !== 'environmentId') next.delete('offset');
    setParams(next);
  }

  /** Persist a validated reservation, preserving server conflict messages. */
  async function reserve(event) {
    event.preventDefault();
    if (!canEdit) return;
    setError('');
    setMessage('');
    if (!start || !end || new Date(start) >= new Date(end)) {
      setError('Reservation end must be after start.');
      return;
    }
    setBusy(true);
    try {
      await reserveEnvironment(selected, {
        actor,
        purpose,
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
      });
      setMessage('Reservation recorded with a self-declared demo identity.');
      setRetry((value) => value + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  /** Persist a manual assessment and refresh the current filtered page. */
  async function assess(event) {
    event.preventDefault();
    if (!canEdit) return;
    setError('');
    setMessage('');
    setBusy(true);
    try {
      await assessEnvironment(selected, { actor, ...assessment });
      setMessage('Manual readiness assessment recorded.');
      setRetry((value) => value + 1);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content-wrap">
      <div className="page-heading">
        <div>
          <div className="eyebrow">APPLICATION MASTER · SAMPLE DATA</div>
          <h1>Environment Management</h1>
          <p>Review environment inventory, readiness and reservations.</p>
        </div>
      </div>
      <p className="scope-note">
        Fictional records only. Status is manually entered, not monitored. Names are self-declared
        demo identities, not authentication; no systems are connected.
      </p>
      <div className="filter-panel">
        <h2>Filter environments</h2>
        {applicationId && <p>Application filter: {applicationId} <button className="button secondary" onClick={() => filter('applicationId', '')}>Clear application filter</button></p>}
        <div className="filter-grid">
          <label>
            Availability
            <select
              value={availability}
              onChange={(event) => filter('availability', event.target.value)}
            >
              <option value="">All availability</option>
              <option>Available</option>
              <option>Unavailable</option>
              <option>Maintenance</option>
            </select>
          </label>
          <label>
            Readiness
            <select value={readiness} onChange={(event) => filter('readiness', event.target.value)}>
              <option value="">All readiness</option>
              <option>Ready</option>
              <option>Not Ready</option>
            </select>
          </label>
        </div>
      </div>
      <p role="status" className="notice">
        {message}
      </p>
      {error && (
        <div className="filter-panel">
          <p role="alert">{error}</p>
          <button className="button secondary" onClick={() => setRetry((value) => value + 1)}>
            Retry inventory
          </button>
        </div>
      )}
      <Panel
        title="Environment inventory"
        subtitle="Select a record to inspect its context and recorded actions."
        className="detail-panel"
      >
        {loading && (
          <p role="status" className="panel-foot">
            Loading environments…
          </p>
        )}
        {result && (
          <div className="operations-list">
            {result.items.length === 0 ? (
              <p>No environments match this page.</p>
            ) : (
              <label>
                Environment
                <select
                  aria-label="Environment"
                  value={selected}
                  onChange={(event) => {
                    setSelected(event.target.value);
                    filter('environmentId', event.target.value);
                    setError('');
                    setMessage('');
                  }}
                >
                  {result.items.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.name} · {item.id}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="operations-actions panel-foot" aria-label="Environment pagination">
              <span>
                {result.items.length
                  ? `${offset + 1}–${offset + result.items.length} of ${result.total}`
                  : `0 shown · ${result.total} matching`}
              </span>
              <button
                className="button secondary"
                disabled={offset === 0}
                onClick={() => filter('offset', String(Math.max(0, offset - 10)))}
              >
                Previous
              </button>
              <button
                className="button secondary"
                disabled={offset + 10 >= result.total}
                onClick={() => filter('offset', String(offset + 10))}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </Panel>
      {environment && (
        <>
          <Panel
            title={environment.name}
            subtitle={`${environment.id} · ${environment.type} · ${environment.segment}`}
            className="detail-panel"
          >
            <div className="detail-grid">
              <div>
                <strong>Application</strong>
                <p>
                  {environment.linkedApplication ? (
                    <Link to={`/applications/${encodeURIComponent(environment.linkedApplication.id)}`}>
                      {environment.linkedApplication.name}
                    </Link>
                  ) : `${environment.application || 'Not recorded'} (unlinked)`}
                </p>
              </div>
              <div>
                <strong>Owner</strong>
                <p>{environment.owner}</p>
              </div>
              <div>
                <strong>Recorded release reference</strong>
                <p>
                  {environment.linkedRelease ? (
                    <><Link to={`/releases/${encodeURIComponent(environment.linkedRelease.id)}`}>
                      {environment.linkedRelease.name}
                    </Link> · {environment.linkedRelease.deploymentStatus} (sample status; not proof of current deployment)</>
                  ) : `${environment.currentRelease || 'Not recorded'} (unlinked)`}
                </p>
              </div>
              <div>
                <strong>Availability / health</strong>
                <p>
                  {environment.availability} / {environment.health}
                </p>
              </div>
              <div>
                <strong>Readiness / data refresh</strong>
                <p>
                  {environment.readiness} / {environment.dataRefreshStatus}
                </p>
              </div>
              <div>
                <strong>Last refresh</strong>
                <p>{environment.lastRefreshDate}</p>
              </div>
              <div>
                <strong>Active users</strong>
                <p>{environment.activeUsers} (sample)</p>
              </div>
              <div>
                <strong>Maintenance window</strong>
                <p>{environment.maintenanceWindow}</p>
              </div>
              <div>
                <strong>Capacity</strong>
                <p>{environment.capacity}</p>
              </div>
              <div>
                <strong>Dependencies</strong>
                <p>{environment.dependencies}</p>
              </div>
              <div>
                <strong>Monitoring link</strong>
                <p>{environment.monitoringLink || 'Not connected'}</p>
              </div>
              <div>
                <strong>Incident history</strong>
                <p>{environment.incidentHistory.join('; ')}</p>
              </div>
            </div>
            <div className="operations-list">
              <h3>Reservations</h3>
              {environment.reservations.length ? (
                environment.reservations.map((item) => (
                  <p key={item.id}>
                    {item.start} – {item.end} · {item.actor} · {item.purpose}
                  </p>
                ))
              ) : (
                <p>No reservations recorded.</p>
              )}
              <h3>Assessment history</h3>
              {environment.history.length ? (
                environment.history
                  .slice()
                  .reverse()
                  .map((item, index) => (
                    <p key={`${item.at}-${index}`}>
                      {item.at} · {item.actor} · {item.readiness} · {item.note}
                    </p>
                  ))
              ) : (
                <p>No assessments recorded.</p>
              )}
            </div>
          </Panel>
          <div className="filter-panel">
            <label>
              Self-declared demo actor{' '}
              <input
                required
                maxLength="100"
                value={actor}
                onChange={(event) => setActor(event.target.value)}
              />
            </label>
            <p>
              This name is not verified or authorized. Persona permissions are a UI demonstration,
              not API authorization.
            </p>
            {!canEdit && <p>Reservations and assessments are unavailable for this demo persona.</p>}
          </div>
          <form className="filter-panel" onSubmit={reserve}>
            <h2>Reserve environment</h2>
            <p>Times use your browser's local time. Overlapping windows are rejected.</p>
            <div className="filter-grid">
              <label>
                Purpose
                <input
                  required
                  minLength="3"
                  maxLength="200"
                  value={purpose}
                  onChange={(event) => setPurpose(event.target.value)}
                />
              </label>
              <label>
                Start
                <input
                  type="datetime-local"
                  required
                  value={start}
                  onChange={(event) => setStart(event.target.value)}
                />
              </label>
              <label>
                End
                <input
                  type="datetime-local"
                  required
                  value={end}
                  onChange={(event) => setEnd(event.target.value)}
                />
              </label>
            </div>
            <div className="operations-actions">
              <button className="button primary" disabled={!canEdit || busy || !actor.trim()}>
                Reserve
              </button>
            </div>
          </form>
          <form className="filter-panel" onSubmit={assess}>
            <h2>Update readiness</h2>
            <p>Ready requires available, healthy and ready data; this is a manual assessment.</p>
            <div className="filter-grid">
              {[
                [
                  'availability',
                  'Assessment availability',
                  ['Available', 'Unavailable', 'Maintenance'],
                ],
                ['health', 'Health', ['Healthy', 'Degraded', 'Down']],
                ['dataRefreshStatus', 'Data refresh status', ['Ready', 'Pending', 'Failed']],
                ['readiness', 'Assessment readiness', ['Ready', 'Not Ready']],
              ].map(([key, label, options]) => (
                <label key={key}>
                  {label}
                  <select
                    aria-label={label}
                    value={assessment[key]}
                    onChange={(event) =>
                      setAssessment({ ...assessment, [key]: event.target.value })
                    }
                  >
                    {options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                Assessment note
                <input
                  required
                  minLength="3"
                  maxLength="300"
                  value={assessment.note}
                  onChange={(event) => setAssessment({ ...assessment, note: event.target.value })}
                />
              </label>
            </div>
            <div className="operations-actions">
              <button className="button primary" disabled={!canEdit || busy || !actor.trim()}>
                Save assessment
              </button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}
