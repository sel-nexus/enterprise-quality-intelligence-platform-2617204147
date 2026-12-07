/** Show sample release readiness, procedures and post-deployment outcomes. */
import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { useWorkspace } from '../context/WorkspaceContext';
import { canSaveAction } from '../data/store';
import { getQuality, getQualityDetail, getReleaseSuites, reviewRelease, waiveGate } from '../data/api';

/** Display labelled fields in the existing detail layout. */
function Fields({ fields }) {
  return <div className="detail-grid">{fields.map(([label, value]) => <div key={label}><strong>{label}</strong><p>{value ?? 'Not recorded'}</p></div>)}</div>;
}
Fields.propTypes = { fields: PropTypes.arrayOf(PropTypes.array).isRequired };

/** Reset route-specific state before rendering a different quality record or view. */
export default function Quality({ view }) {
  const { releaseId, procedureId } = useParams();
  return <QualityPage key={JSON.stringify([view, releaseId, procedureId])} view={view} />;
}
Quality.propTypes = { view: PropTypes.oneOf(['releases', 'release', 'governance', 'procedure', 'outcomes']).isRequired };

/** Read the requested sample workspace and persist user-entered decisions. */
function QualityPage({ view }) {
  const { releaseId, procedureId } = useParams();
  const [params, setParams] = useSearchParams();
  const rawOffset = Number(params.get('offset'));
  const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 2147483647 ? rawOffset : 0;
  const { workspace } = useWorkspace();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [version, setVersion] = useState(0);
  const [reason, setReason] = useState('');
  const [gate, setGate] = useState('GATE-01');
  const [decision, setDecision] = useState('Approved');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [suitePage, setSuitePage] = useState(null);
  const [suiteOffset, setSuiteOffset] = useState(0);
  const [suiteLoading, setSuiteLoading] = useState(false);
  const [suiteError, setSuiteError] = useState('');
  const [suiteVersion, setSuiteVersion] = useState(0);
  const allowed = canSaveAction(workspace.persona);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setData(null);
    setError('');
    const kind = view === 'procedure' || view === 'governance' ? 'procedures' : 'releases';
    const id = kind === 'procedures' ? procedureId : releaseId;
    (id ? getQualityDetail(kind, id) : getQuality(kind, { offset: String(offset) }))
      .then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) setError(failure.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [view, releaseId, procedureId, version, offset]);

  useEffect(() => { setSuiteOffset(0); }, [releaseId]);

  useEffect(() => {
    if (view !== 'release' || !releaseId) return undefined;
    let active = true;
    setSuiteLoading(true);
    setSuitePage(null);
    setSuiteError('');
    getReleaseSuites(releaseId, suiteOffset)
      .then((page) => { if (active) setSuitePage(page); })
      .catch((failure) => { if (active) setSuiteError(failure.message); })
      .finally(() => { if (active) setSuiteLoading(false); });
    return () => { active = false; };
  }, [view, releaseId, suiteOffset, suiteVersion]);

  /** Persist a review or waiver as a fictional, unauthenticated decision. */
  async function submit(event, type) {
    event.preventDefault();
    if (!allowed || saving) return;
    setSaving(true);
    setError('');
    try {
      const payload = { reviewer: workspace.persona, reason };
      const updated = type === 'review' ? await reviewRelease(releaseId, { ...payload, decision }) : await waiveGate(releaseId, gate, payload);
      setData(updated);
      setReason('');
      setNotice('Decision saved to MongoDB. The sample recommendation is not recalculated.');
    } catch (failure) { setError(failure.message); } finally { setSaving(false); }
  }

  if (loading) return <div className="content-wrap"><p role="status">Loading quality records…</p></div>;
  if (!data) return <div className="content-wrap"><p role="alert">{error || 'No record available.'}</p><button className="button secondary" onClick={() => setVersion(version + 1)}>Retry</button><p><Link to="/hth/releases">Release readiness</Link></p></div>;

  const header = (title, description) => <div className="page-heading"><div><div className="eyebrow">QUALITY OPERATIONS · SAMPLE DATA</div><h1>{title}</h1><p>{description}</p></div></div>;
  const sampleNote = <p className="scope-note">Fictional records and fixed sample scores, not live integrations or AI. Persona controls are illustrative; the API has no authentication or authorization.</p>;
  if (view === 'release') {
    const r = data;
    return <div className="content-wrap">
      <Link to="/hth/releases">← Release readiness</Link>
      {header(r.name, `${r.id} · ${r.segment} · ${r.recommendation}`)}
      {sampleNote}
      {error && <p role="alert">{error}</p>}
      <p role="status">{notice}</p>
      <Panel title="Release readiness" subtitle="Scores and recommendation are illustrative, not calculated policy results.">
        <Fields fields={[
          ['Application', <Link to={`/applications/${r.applicationId}`}>{r.application}</Link>], ['Release date', r.releaseDate], ['Release owner', r.releaseOwner], ['QE owner', r.qeOwner],
          ['Overall readiness', r.readinessScore], ['Business readiness', r.businessScore], ['Technical readiness', r.technicalScore], ['Quality readiness', r.qualityScore], ['Operational readiness', r.operationalScore],
          ['Deployment confidence', r.deploymentConfidence], ['Risk', r.riskRating], ['Sample gate status', r.gateStatus], ['Open defects', r.openDefects], ['Critical defects', r.criticalDefects],
          ['Test completion', `${r.testCompletion}%`], ['Automation execution', `${r.automationExecution}%`], ['Regression', r.regressionStatus], ['Security', r.securityStatus], ['Performance', r.performanceStatus], ['Accessibility', r.accessibilityStatus], ['Required approvals', r.requiredApprovals], ['Review status', r.reviewStatus], ['Recommendation', r.recommendation],
        ]} />
      </Panel>
      <Panel title="Quality gates" className="detail-panel" subtitle="Evidence references are examples, not connected artifacts.">
        <div className="table-scroll"><table><thead><tr><th>Check</th><th>Result</th><th>Evidence</th></tr></thead><tbody>{r.gates.map((item) => <tr key={item.id}><td>{item.name}<small>{item.id}</small></td><td>{item.status}</td><td>{item.evidence}</td></tr>)}</tbody></table></div>
      </Panel>
      <Panel title="Linked delivery and evidence" className="detail-panel">
        <Fields fields={[
          ['Stories', r.stories.join(', ')], ['Features', r.features.join(', ')], ['Defects', r.defects.join(', ') || 'None'], ['Test cases', r.testCases.join(', ')],
          ['Execution', <Link to={`/executions/${r.executionId}`}>{r.executionId}</Link>],
          ['Automated results', r.automatedResults], ['Manual results', r.manualResults], ['Unit results', r.unitResults], ['Code coverage', r.codeCoverage], ['SonarQube', r.codeQuality], ['Checkmarx', r.securityScan], ['CAST', r.architectureScan], ['Pipeline', r.pipelineStatus], ['Deployment', r.deploymentStatus], ['Environment readiness', r.environmentReadiness], ['Test data readiness', r.testDataReadiness], ['Evidence', r.evidence.join(', ')], ['Risk summary', r.riskSummary],
        ]} />
      </Panel>
      <Panel title="Linked test suites" className="detail-panel">
        {suiteLoading && <p role="status">Loading linked suites…</p>}
        {suiteError && <div><p role="alert">Unable to load linked suites: {suiteError}</p><button type="button" className="button secondary" onClick={() => setSuiteVersion((value) => value + 1)}>Retry suites</button></div>}
        {!suiteLoading && !suiteError && suitePage && (
          <>
            {suitePage.items.length ? <ul>{suitePage.items.map((suite) => <li key={suite.id}><Link to={`/test-suites/${encodeURIComponent(suite.id)}`}>{suite.name} · {suite.id}</Link></li>)}</ul> : <p>No linked test suites.</p>}
            {suitePage.total > 100 && <div className="operations-actions"><button type="button" className="button secondary" disabled={suiteOffset === 0} onClick={() => setSuiteOffset(Math.max(0, suiteOffset - 100))}>Previous suites</button><span>Showing {suiteOffset + 1}–{suiteOffset + suitePage.items.length} of {suitePage.total}</span><button type="button" className="button secondary" disabled={suiteOffset + suitePage.items.length >= suitePage.total} onClick={() => setSuiteOffset(suiteOffset + 100)}>Next suites</button></div>}
          </>
        )}
      </Panel>
      <Panel title="Review and waiver" className="detail-panel" subtitle="Mock persona controls only; no security or verified identity is provided.">
        {!allowed && <p>This persona has view-only controls.</p>}
        <form onSubmit={(event) => submit(event, event.nativeEvent.submitter?.value || 'review')} className="filter-panel">
          <div className="filter-grid">
            <label>Decision<select value={decision} onChange={(event) => setDecision(event.target.value)}><option>Approved</option><option>Changes Requested</option></select></label>
            <label>Gate for waiver<select value={gate} onChange={(event) => setGate(event.target.value)}>{r.gates.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label>Decision reason<input required minLength={3} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
          </div>
          <div className="operations-actions"><button type="submit" value="review" className="button primary" disabled={!allowed || saving}>Save review</button><button type="submit" value="waiver" className="button secondary" disabled={!allowed || saving}>Save waiver</button></div>
        </form>
        <h3>Approval and waiver history</h3>
        {r.history.length ? r.history.map((entry, index) => <p key={`${entry.at}-${index}`}>{entry.type} · {entry.decision || entry.gateId} · {entry.reviewer} · {entry.reason} · {entry.at}</p>) : <p>No decisions recorded.</p>}
      </Panel>
      <Panel title="Post-deployment sample" className="detail-panel" action={<Link to="/post-deployment">All outcomes</Link>}><Fields fields={Object.entries(r.postDeployment).map(([key, value]) => [key, value])} /></Panel>
    </div>;
  }
  if (view === 'procedure') {
    const p = data;
    return <div className="content-wrap"><Link to="/governance">← Governance</Link>{header(p.name, `${p.id} · ${p.status}`)}{sampleNote}<Panel title="Procedure details"><Fields fields={[
      ['Description', p.description], ['Applicability', p.applicability], ['Required evidence', p.requiredEvidence], ['Required approval', p.requiredApproval], ['Applicable test types', p.testTypes], ['Applicable release types', p.releaseTypes], ['Compliance rule', p.complianceRule], ['Status', p.status], ['Owner', p.owner], ['Last updated', p.lastUpdated], ['Segment', p.segment], ['Application', <Link to={`/applications/${p.applicationId}`}>{p.applicationId}</Link>], ['Release', <Link to={`/releases/${p.releaseId}`}>{p.releaseId}</Link>], ['Audit history', p.auditHistory.join(' · ')],
    ]} /></Panel></div>;
  }
  const items = data.items.filter((item) => workspace.segment === 'All segments' || item.segment === workspace.segment);
  return <div className="content-wrap">
    {header(view === 'governance' ? 'Governance & compliance' : view === 'outcomes' ? 'Post-deployment monitoring' : 'Release readiness', 'Review linked fictional records and evidence.')}
    {sampleNote}
    <p className="scope-note">Segment filtering applies to the current page. Showing records {data.items.length ? offset + 1 : 0}–{offset + data.items.length} of {data.total}.</p>
    <div className="operations-actions"><Link to="/hth/releases">Release readiness</Link><Link to="/governance">Governance</Link><Link to="/post-deployment">Post-deployment</Link></div>
    <Panel title={view === 'governance' ? 'Governance procedures' : view === 'outcomes' ? 'Sample outcomes' : 'Releases'} className="detail-panel">
      <div className="table-scroll"><table><thead><tr><th>Record</th><th>Segment</th><th>Status</th><th>Owner / application</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><Link to={view === 'governance' ? `/governance/${item.id}` : `/releases/${item.id}`}>{item.name}</Link><small>{item.id}</small></td><td>{item.segment}</td><td>{view === 'governance' ? item.status : view === 'outcomes' ? item.postDeployment.productionHealth : item.recommendation}</td><td>{view === 'governance' ? item.owner : item.application}</td></tr>)}</tbody></table></div>
      {!items.length && <p className="empty-state">No records for this segment on this page.</p>}
      <div className="operations-actions" aria-label="Quality records pagination">
        <button type="button" className="button secondary" disabled={offset === 0} onClick={() => setParams({ offset: String(Math.max(0, offset - 100)) })}>Previous records</button>
        <button type="button" className="button secondary" disabled={offset + 100 >= data.total} onClick={() => setParams({ offset: String(offset + 100) })}>Next records</button>
      </div>
    </Panel>
  </div>;
}
QualityPage.propTypes = { view: PropTypes.oneOf(['releases', 'release', 'governance', 'procedure', 'outcomes']).isRequired };
