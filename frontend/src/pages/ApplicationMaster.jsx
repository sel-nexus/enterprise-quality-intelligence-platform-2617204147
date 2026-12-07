/** Browse fictional application context without connecting external systems. */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { getApplication, getApplications, getApplicationMaster } from '../data/api';

const views = {
  apis: {
    title: 'APIs & Services',
    field: 'API / service references',

  },
  technologies: {
    title: 'Technologies & Frameworks',
    field: 'Recorded technology stack',
    message: 'Technology stacks are free-text values from application records; individual frameworks and versions are not separately verified.',
  },
  dependencies: {
    title: 'Dependencies',
    field: 'Dependency references',

  },
  ownership: {
    title: 'Ownership & Contacts',
    field: 'Recorded owner',

  },
};

/** Show a bounded page of application records with shareable filters. */
function TechnologyMaster({ view }) {
  const config = views[view];
  const { workspace } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const rawOffset = Number(params.get('offset'));
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 ? rawOffset : 0;
  const search = params.get('search') || '';
  const applicationId = params.get('application') || '';

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const load = applicationId
      ? getApplication(applicationId).then((item) => ({ items: [item], total: 1 }))
      : getApplications(50, offset);
    load.then((result) => {
      if (active) setPage(result);
    }).catch((failure) => {
      if (active) setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [offset, revision, applicationId]);

  /** Update URL state without discarding the other filters. */
  function updateParam(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: key === 'search' });
  }

  const visible = page.items.filter((item) => {
    const matchesSegment = workspace.segment === 'All segments' || item.segment === workspace.segment;
    const text = [item.id, item.name, item.owner, item.technology, item.capability, item.segment].join(' ').toLowerCase();
    return matchesSegment && text.includes(search.trim().toLowerCase());
  });

  return (
    <div className="content-wrap">
      <div className="breadcrumbs"><Link to="/applications">APPLICATION MASTER</Link> / {config.title.toUpperCase()}</div>
      <div className="page-heading">
        <div>
          <div className="eyebrow">APPLICATION INTELLIGENCE</div>
          <h1>{config.title}</h1>
          <p>Application records from the fictional demonstration inventory; no live systems are connected.</p>
        </div>
      </div>
      <p className="master-scope">{config.message}</p>
      {applicationId && <p className="scope-note">Showing the selected application. <Link to="?">Browse all applications</Link></p>}
      <section className="filter-panel" aria-label={`${config.title} filters`}>
        <h2>Filter application records</h2>
        <div className="filter-grid">
          <label>Search applications, owners, technologies
            <input value={search} onChange={(event) => updateParam('search', event.target.value)} />
          </label>
        </div>
        <p>The workspace segment and search apply to the current page only.</p>
      </section>
      {loading ? <p role="status" className="scope-note">Loading application records…</p> : error ? (
        <div className="filter-panel" role="alert">
          <p>Application records unavailable: {error}</p>
          <button className="button secondary" onClick={() => setRevision((value) => value + 1)}>Retry</button>
        </div>
      ) : (
        <Panel title="Application records" subtitle={`${visible.length} matching on this page · ${page.total} total records`} className="detail-panel">
          <div className="table-scroll">
            <table>
              <thead>
                <tr><th>Application</th><th>Segment</th><th>Business capability</th><th>{config.field}</th></tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <tr key={item.id}>
                    <td><Link to={`/applications/${encodeURIComponent(item.id)}`}>{item.name}</Link><small>{item.id}</small></td>
                    <td>{item.segment}</td>
                    <td>{item.capability}</td>
                    <td>{view === 'technologies' ? item.technology || 'Not recorded' : view === 'ownership' ? item.owner || 'Not recorded' : 'Not recorded'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {visible.length === 0 && <p className="empty-state">No application records match on this page.</p>}
          <div className="operations-actions master-pagination">
            <button className="button secondary" disabled={applicationId || offset === 0} onClick={() => updateParam('offset', String(Math.max(0, offset - 50)))}>Previous page</button>
            <span>Records {page.items.length ? (applicationId ? 1 : offset + 1) : 0}–{applicationId ? page.items.length : offset + page.items.length} of {page.total}</span>
            <button className="button secondary" disabled={applicationId || offset + page.items.length >= page.total || page.items.length === 0} onClick={() => updateParam('offset', String(offset + 50))}>Next page</button>
          </div>
        </Panel>
      )}
    </div>
  );
}
TechnologyMaster.propTypes = { view: PropTypes.oneOf(Object.keys(views)).isRequired };

/** Browse fictional service, dependency, or contact records from the API. */
function ReferenceMaster({ view }) {
  const config = views[view];
  const { workspace } = useWorkspace();
  const [params, setParams] = useSearchParams();
  const [page, setPage] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const search = params.get('search') || '';
  const applicationId = params.get('application') || '';
  const rawOffset = Number(params.get('offset'));
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 100000 ? rawOffset : 0;
  const segment = workspace.segment === 'All segments' ? '' : workspace.segment;

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const filters = { limit: '50', offset: String(offset) };
    if (applicationId) filters.applicationId = applicationId;
    if (segment) filters.segment = segment;
    if (search.trim()) filters.search = search.trim();
    getApplicationMaster(view, filters).then((result) => {
      if (active) setPage(result);
    }).catch((failure) => {
      if (active) setError(failure.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [view, offset, applicationId, segment, search, revision]);

  /** Keep filter and pagination state shareable. */
  function updateParam(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key === 'search') next.delete('offset');
    setParams(next, { replace: key === 'search' });
  }

  return (
    <div className="content-wrap">
      <div className="breadcrumbs"><Link to="/applications">APPLICATION MASTER</Link> / {config.title.toUpperCase()}</div>
      <div className="page-heading">
        <div>
          <div className="eyebrow">APPLICATION INTELLIGENCE</div>
          <h1>{config.title}</h1>
          <p>Fictional demonstration records; no live systems or directories are connected.</p>
        </div>
      </div>
      {applicationId && <p className="scope-note">Showing the selected application. <Link to="?">Browse all applications</Link></p>}
      <section className="filter-panel" aria-label={`${config.title} filters`}>
        <h2>Filter records</h2>
        <div className="filter-grid">
          <label>Search catalog records
            <input value={search} maxLength={100} onChange={(event) => updateParam('search', event.target.value)} />
          </label>
        </div>
        <p>Search and workspace segment filter the complete catalog.</p>
      </section>
      {loading ? <p role="status" className="scope-note">Loading catalog records…</p> : error ? (
        <div className="filter-panel" role="alert">
          <p>Catalog records unavailable: {error}</p>
          <button className="button secondary" onClick={() => setRevision((value) => value + 1)}>Retry</button>
        </div>
      ) : (
        <Panel title="Catalog records" subtitle={`${page.total} matching records`} className="detail-panel">
          <div className="table-scroll">
            <table>
              <thead><tr><th>Application</th><th>Segment</th><th>{config.title}</th><th>Details</th></tr></thead>
              <tbody>
                {page.items.map((item) => (
                  <tr key={item.id}>
                    <td><Link to={`/applications/${encodeURIComponent(item.applicationId)}`}>{item.application}</Link><small>{item.applicationId}</small></td>
                    <td>{item.segment}</td>
                    <td>{item.name}<small>{item.category} · {item.id}</small></td>
                    <td>
                      {item.description}
                      {item.email && <small>{item.email} (fictional)</small>}
                      {item.targetApplicationId && <small>Depends on <Link to={`/applications/${encodeURIComponent(item.targetApplicationId)}`}>{item.targetApplication}</Link> ({item.targetApplicationId})</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {page.items.length === 0 && <p className="empty-state">No catalog records match these filters.</p>}
          <div className="operations-actions master-pagination">
            <button className="button secondary" disabled={offset === 0} onClick={() => updateParam('offset', String(Math.max(0, offset - 50)))}>Previous page</button>
            <span>Records {page.items.length ? offset + 1 : 0}–{offset + page.items.length} of {page.total}</span>
            <button className="button secondary" disabled={offset + page.items.length >= page.total || !page.items.length} onClick={() => updateParam('offset', String(offset + 50))}>Next page</button>
          </div>
        </Panel>
      )}
    </div>
  );
}
ReferenceMaster.propTypes = { view: PropTypes.oneOf(['apis', 'dependencies', 'ownership']).isRequired };

/** Select the appropriate catalog for the requested workspace. */
export default function ApplicationMaster({ view }) {
  return view === 'technologies' ? <TechnologyMaster view={view} /> : <ReferenceMaster view={view} />;
}
ApplicationMaster.propTypes = { view: PropTypes.oneOf(Object.keys(views)).isRequired };
