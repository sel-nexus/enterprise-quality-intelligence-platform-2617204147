/** Browse fictional defects and unit results from the testing API. */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { getApplication, getTesting, getTestingDetail } from '../data/api';

/** Show a bounded inventory and independently loaded, shareable record detail. */
export default function HthInventory({ view, scope, segment }) {
  const [params, setParams] = useSearchParams();
  const kind = view === 'defects' ? 'defects' : 'unit-results';
  const selected = params.get('record') || '';
  const search = (params.get('search') || '').trim();
  const status = params.get('status') || '';
  const rawOffset = params.get('offset') || '0';
  const offset = /^\d+$/.test(rawOffset) && Number.isSafeInteger(Number(rawOffset)) ? Number(rawOffset) : 0;
  const [page, setPage] = useState(null);
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [detailError, setDetailError] = useState('');
  const [listRevision, setListRevision] = useState(0);
  const [detailRevision, setDetailRevision] = useState(0);
  const listKey = JSON.stringify([kind, scope, segment, search, status, offset, listRevision]);
  const detailKey = JSON.stringify([kind, selected, scope, segment, detailRevision]);

  useEffect(() => {
    let active = true;
    setPage(null);
    setError('');
    getTesting(kind, { ...(scope && { applicationId: scope }), ...(segment !== 'All segments' && { segment }), ...(search && { search }), ...(status && { status }), offset }).then((result) => {
      if (active) setPage({ key: listKey, result });
    }).catch((failure) => { if (active) setError({ key: listKey, message: failure.message }); });
    return () => { active = false; };
  }, [listKey]);

  useEffect(() => {
    let active = true;
    setDetail(null);
    setDetailError('');
    if (selected) getTestingDetail(kind, selected).then(async (result) => {
      if (!result?.applicationId) throw new Error('Record has no application');
      const application = await getApplication(result.applicationId);
      if (!application || application.id !== result.applicationId) throw new Error('Application not found');
      if (active) setDetail({ key: detailKey, result, application });
    }).catch((failure) => { if (active) setDetailError({ key: detailKey, message: failure.message }); });
    return () => { active = false; };
  }, [detailKey]);

  const update = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key === 'status') next.delete('offset');
    setParams(next);
  };
  const currentPage = page?.key === listKey ? page.result : null;
  const currentDetail = detail?.key === detailKey ? detail.result : null;
  const currentError = error?.key === listKey ? error.message : '';
  const currentDetailError = detailError?.key === detailKey ? detailError.message : '';
  const allowedDetail = currentDetail && (!scope || scope === currentDetail.applicationId) && (segment === 'All segments' || detail.application.segment === segment);
  const path = view === 'defects' ? '/hth/defects' : '/hth/unit-tests';
  return <>
    <section className="filter-panel" aria-label="Inventory status filter">
      <label>Status<select value={status} onChange={(event) => update('status', event.target.value)}>
        <option value="">All statuses</option>
        {(view === 'defects' ? ['Open', 'In Review', 'Closed'] : ['Passed', 'Failed', 'Blocked']).map((value) => <option key={value}>{value}</option>)}
      </select></label>
    </section>
    <Panel title={view === 'defects' ? 'Fictional defect inventory' : 'Fictional unit test results'} subtitle="Sample records only; no external tracker, test runner or coverage system is connected.">
      {currentError && <p role="alert">{currentError} <button className="text-button" onClick={() => setListRevision((value) => value + 1)}>Retry inventory</button></p>}
      {!currentPage && !currentError && <p role="status">Loading inventory…</p>}
      {currentPage && <>
        <p>Showing {currentPage.items.length ? offset + 1 : 0}–{currentPage.items.length ? offset + currentPage.items.length : 0} of {currentPage.total} matching records. Release summary counts are separate illustrative values.</p>
        {currentPage.items.length ? <div className="operations-list">{currentPage.items.map((item) => {
          const next = new URLSearchParams(params);
          next.set('record', item.id);
          return <p key={item.id}><Link to={`${path}?${next}`}>{item.id} · {item.title || item.name}</Link> · {item.status} · {item.severity || item.framework} · {item.applicationId}</p>;
        })}</div> : <p className="empty-state">No records match these filters. Try another search, status, or application.</p>}
        <button className="text-button" disabled={offset === 0} onClick={() => update('offset', String(Math.max(0, offset - 100)))}>Previous page</button>
        <button className="text-button" disabled={offset + currentPage.items.length >= currentPage.total} onClick={() => update('offset', String(offset + 100))}>Next page</button>
      </>}
    </Panel>
    {selected && <Panel title="Record detail" subtitle="Stored fictional example">
      {currentDetailError && <p role="alert">{currentDetailError} <button className="text-button" onClick={() => setDetailRevision((value) => value + 1)}>Retry detail</button></p>}
      {!currentDetail && !currentDetailError && <p role="status">Loading record detail…</p>}
      {currentDetail && !allowedDetail && <p>Record is outside the selected application or segment. Change scope to view it.</p>}
      {allowedDetail && <>
        <h3>{currentDetail.id} · {currentDetail.title || currentDetail.name}</h3>
        <p>Status: {currentDetail.status} · {view === 'defects' ? `Severity: ${currentDetail.severity} · Owner: ${currentDetail.owner}` : `Framework: ${currentDetail.framework} · Duration: ${currentDetail.durationMs} ms · Date: ${currentDetail.date}`}</p>
        <p>{currentDetail.description || currentDetail.details}</p>
        {currentDetail.source && <p>{currentDetail.source}</p>}
        <p><Link to={`/applications/${encodeURIComponent(currentDetail.applicationId)}`}>Application {currentDetail.applicationId}</Link>{currentDetail.releaseId && <> · <Link to={`/releases/${encodeURIComponent(currentDetail.releaseId)}`}>Release {currentDetail.releaseId}</Link></>}{currentDetail.executionId && <> · <Link to={`/executions/${encodeURIComponent(currentDetail.executionId)}`}>Execution {currentDetail.executionId}</Link></>}</p>
      </>}
      <button className="text-button" onClick={() => update('record', '')}>Close detail</button>
    </Panel>}
  </>;
}
HthInventory.propTypes = { view: PropTypes.oneOf(['defects', 'units']).isRequired, scope: PropTypes.string.isRequired, segment: PropTypes.string.isRequired };
