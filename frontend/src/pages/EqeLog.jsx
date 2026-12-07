/** Browse fictional EQE events using server-side filters and pagination. */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { getEqeLog } from '../data/api';

const views = ['All', 'Deployments', 'Executions', 'Environments', 'Alerts', 'Governance'];
const categories = ['Automation', 'Test Data', 'Execution', 'Service Virtualization', 'Governance'];
const pageSize = 5;

/** Display a shareable, filtered event history and related local records. */
export default function EqeLog() {
  const [params, setParams] = useSearchParams();
  const view = views.includes(params.get('view')) ? params.get('view') : 'All';
  const category = categories.includes(params.get('category')) ? params.get('category') : '';
  const rawOffset = params.get('offset');
  const offset = rawOffset && /^\d+$/.test(rawOffset) && Number(rawOffset) <= 2147483647 ? Number(rawOffset) : 0;
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setResult(null);
    const filters = { view, limit: String(pageSize), offset: String(offset) };
    if (category) filters.category = category;
    getEqeLog(filters)
      .then((data) => { if (active) setResult(data); })
      .catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view, category, offset, retry]);

  /** Update navigable filters without losing the other selection. */
  function change(changes) {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => {
      if (value) next.set(key, String(value));
      else next.delete(key);
    });
    setParams(next);
  }

  return (
    <div className="content-wrap">
      <div className="page-heading">
        <div>
          <div className="eyebrow">HUMANA TEST HARNESS · SAMPLE DATA</div>
          <h1>EQE Log</h1>
          <p>Browse illustrative quality events across the delivery lifecycle.</p>
        </div>
      </div>
      <p className="scope-note">Fictional, seeded history only; no live monitoring, external connections, or notifications.</p>
      <Panel title="Event history" subtitle="Views and categories can be combined; newest events appear first.">
        <div className="filter-panel">
          <nav className="operations-actions" aria-label="Event views">
            {views.map((item) => <button key={item} type="button" className={`button ${view === item ? 'primary' : 'secondary'}`} aria-pressed={view === item} onClick={() => change({ view: item, offset: '' })}>{item}</button>)}
          </nav>
          <div className="filter-grid">
            <label>Category
              <select value={category} onChange={(event) => change({ category: event.target.value, offset: '' })}>
                <option value="">All categories</option>
                {categories.map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
          </div>
        </div>
        {loading && <p role="status">Loading EQE events…</p>}
        {error && <div><p role="alert">{error}</p><button className="button secondary" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
        {result && <>
          {result.items.length === 0 ? <p className="empty-state">No events on this page. Change filters or return to an earlier page.</p> :
            <div className="table-scroll">
              <table>
                <thead><tr><th>Time (UTC)</th><th>Event</th><th>View / category</th><th>Application</th><th>Environment</th><th>Status</th><th>Related record</th></tr></thead>
                <tbody>
                  {result.items.map((item) => <tr key={item.id}>
                    <td>{item.timestamp.replace('T', ' ').replace('Z', '')}</td>
                    <td>{item.summary}<small>{item.id}</small></td>
                    <td>{item.view}<small>{item.category}</small></td>
                    <td><Link to={`/applications/${item.applicationId}`}>{item.application}</Link><small>{item.segment}</small></td>
                    <td>{item.environment}</td>
                    <td>{item.status}</td>
                    <td>
                      {item.executionId && <Link to={`/executions/${item.executionId}`}>{item.executionId}</Link>}
                      {item.releaseId && <Link to={`/releases/${item.releaseId}`}>{item.releaseId}</Link>}
                      {item.procedureId && <Link to={`/governance/${item.procedureId}`}>{item.procedureId}</Link>}
                      {!item.executionId && !item.releaseId && !item.procedureId && '—'}
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
          <div className="panel-foot operations-actions" aria-label="Event pagination">
            <span>{result.items.length ? `${offset + 1}–${offset + result.items.length} of ${result.total}` : `0 shown · ${result.total} matching`}</span>
            <button className="button secondary" disabled={offset === 0} onClick={() => change({ offset: Math.max(0, offset - pageSize) || '' })}>Previous</button>
            <button className="button secondary" disabled={offset + pageSize >= result.total} onClick={() => change({ offset: offset + pageSize })}>Next</button>
          </div>
        </>}
      </Panel>
    </div>
  );
}
