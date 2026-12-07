/** Display persisted, simulated execution results and build history. */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PropTypes from 'prop-types';
import { getExecutionRecords } from '../data/api';
import { Panel } from '../components/Primitives';

export default function ExecutionResults({ executionId }) {
  const [params, setParams] = useSearchParams();
  const status = params.get('resultStatus') || '';
  const analysis = params.get('analysis') || '';
  const search = params.get('resultSearch') || '';
  const offset = Math.min(100000, Math.max(0, Number(params.get('resultOffset')) || 0));
  const [page, setPage] = useState(null);
  const [resultError, setResultError] = useState('');
  const [builds, setBuilds] = useState(null);
  const [buildError, setBuildError] = useState('');
  const [revision, setRevision] = useState(0);
  const [buildOffset, setBuildOffset] = useState(0);

  useEffect(() => {
    let active = true;
    setPage(null);
    setResultError('');
    const filters = { limit: '20', offset: String(offset) };
    if (status) filters.status = status;
    if (analysis) filters.analysis = analysis;
    if (search) filters.search = search;
    getExecutionRecords(executionId, 'results', filters)
      .then((data) => { if (active) setPage(data); })
      .catch((error) => { if (active) setResultError(error.message); });
    return () => { active = false; };
  }, [executionId, status, analysis, search, offset, revision]);

  useEffect(() => {
    let active = true;
    setBuilds(null);
    setBuildError('');
    getExecutionRecords(executionId, 'builds', { limit: '25', offset: String(buildOffset) })
      .then((data) => { if (active) setBuilds(data); })
      .catch((error) => { if (active) setBuildError(error.message); });
    return () => { active = false; };
  }, [executionId, buildOffset, revision]);

  /** Keep result filters and pagination shareable. */
  function updateFilter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'resultOffset') next.delete('resultOffset');
    setParams(next, { replace: key === 'resultSearch' });
  }

  return (
    <>
      <Panel title="Build history" subtitle="Simulated counts; no pipeline connection." className="detail-panel">
        {!builds && !buildError && <p role="status">Loading build history…</p>}
        {buildError && <p role="alert">Build history unavailable: {buildError}</p>}
        {buildError && <button type="button" onClick={() => setRevision((value) => value + 1)}>Retry</button>}
        {builds && builds.items.length === 0 && <p className="empty-state">No build history available.</p>}
        {builds && builds.items.length > 0 && (
          <>
            <p>Passed / Failed / Other test counts by build. Hidden indicates unavailable run information.</p>
            <div aria-label="Build history chart" className="operations-list">
              {builds.items.map((build) => (
                <p key={build.id}>
                  <strong>{build.build}</strong>{' '}
                  {build.available ? (
                    <>
                      Passed <meter aria-label={`${build.build} passed`} min="0" max={Math.max(1, build.passed + build.failed + build.other)} value={build.passed}>{build.passed}</meter> {build.passed} ·{' '}
                      Failed <meter aria-label={`${build.build} failed`} min="0" max={Math.max(1, build.passed + build.failed + build.other)} value={build.failed}>{build.failed}</meter> {build.failed} ·{' '}
                      Other <meter aria-label={`${build.build} other`} min="0" max={Math.max(1, build.passed + build.failed + build.other)} value={build.other}>{build.other}</meter> {build.other}
                    </>
                  ) : 'Hidden · run information unavailable'}
                </p>
              ))}
            </div>
            <div className="table-scroll">
              <table>
                <thead><tr><th>Build</th><th>Date</th><th>Passed</th><th>Failed</th><th>Other</th></tr></thead>
                <tbody>
                  {builds.items.map((build) => (
                    <tr key={build.id}>
                      <td>{build.build}</td><td>{build.date}</td>
                      {build.available ? <><td>{build.passed}</td><td>{build.failed}</td><td>{build.other}</td></> : <td colSpan="3">Hidden · run information unavailable</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="operations-actions">
              <button type="button" disabled={!buildOffset} onClick={() => setBuildOffset(Math.max(0, buildOffset - 25))}>Previous builds</button>
              <span>Builds {buildOffset + 1}–{Math.min(buildOffset + 25, builds.total)} of {builds.total}</span>
              <button type="button" disabled={buildOffset + 25 >= builds.total} onClick={() => setBuildOffset(buildOffset + 25)}>Next builds</button>
            </div>
          </>
        )}
      </Panel>
      <Panel title="Test results" subtitle="Simulated results and evidence metadata; no external files or services are connected." className="detail-panel">
        <div className="filter-grid">
          <label>Search results<input maxLength={120} value={search} onChange={(event) => updateFilter('resultSearch', event.target.value)} /></label>
          <label>Result status<select value={status} onChange={(event) => updateFilter('resultStatus', event.target.value)}><option value="">All statuses</option><option>PASSED</option><option>FAILED</option><option>ERROR</option></select></label>
          <label>Analysis<select value={analysis} onChange={(event) => updateFilter('analysis', event.target.value)}><option value="">All analyses</option><option>Not Started</option><option>In Progress</option><option>Root-caused</option></select></label>
        </div>
        {!page && !resultError && <p role="status">Loading test results…</p>}
        {resultError && <p role="alert">Test results unavailable: {resultError}</p>}
        {resultError && <button type="button" onClick={() => setRevision((value) => value + 1)}>Retry</button>}
        {page && (
          <>
            <p>All results: Passed {page.counts.PASSED || 0} · Failed {page.counts.FAILED || 0} · Error {page.counts.ERROR || 0}</p>
            {page.items.length === 0 ? <p className="empty-state">No results match these filters.</p> : (
              <div className="table-scroll">
                <table>
                  <thead><tr><th>History</th><th>Report</th><th>Status</th><th>Analysis</th><th>Test key</th><th>Summary</th><th>Error description</th><th>Evidence metadata</th></tr></thead>
                  <tbody>
                    {page.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.history}</td><td>{item.report}</td><td>{item.status}</td><td>{item.analysis}</td><td>{item.testKey}</td><td>{item.summary}</td><td>{item.errorDescription || 'None recorded'}</td>
                        <td>{item.evidence.map((evidence) => <p key={evidence.reference}>{evidence.type} · {evidence.reference}<br />{evidence.description}</p>)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="operations-actions">
              <button type="button" disabled={!offset} onClick={() => updateFilter('resultOffset', String(Math.max(0, offset - 20)))}>Previous results</button>
              <span>Results {page.total ? offset + 1 : 0}–{Math.min(offset + page.items.length, page.total)} of {page.total}</span>
              <button type="button" disabled={offset + 20 >= page.total} onClick={() => updateFilter('resultOffset', String(offset + 20))}>Next results</button>
            </div>
          </>
        )}
      </Panel>
    </>
  );
}
ExecutionResults.propTypes = { executionId: PropTypes.string.isRequired };
