/** Render persisted fictional sprint quality snapshots. */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { getInSprint } from '../data/api';
import { MetricCard, Panel } from '../components/Primitives';

const categories = ['Automated', 'Manual', 'Not Required', 'Not Feasible'];
const fields = [['portfolio', 'Portfolio'], ['project', 'Project'], ['squad', 'Squad'], ['sprint', 'Sprint']];

/** Display a shareable filtered sprint dashboard. */
export default function InSprint() {
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const query = params.toString();
  const selected = Object.fromEntries(fields.map(([key]) => [key, params.get(key) ?? (key === 'sprint' ? 'Sprint 25' : '')]));
  const offset = Math.max(0, Number.parseInt(params.get('offset') || '0', 10) || 0);
  const storyView = params.get('storyView') === 'tickets' ? 'tickets' : 'stories';
  const testView = ['automation', 'trends'].includes(params.get('testView')) ? params.get('testView') : 'tests';

  useEffect(() => {
    let active = true;
    const urlParams = new URLSearchParams(query);
    const filters = Object.fromEntries(fields.map(([key]) => [key, urlParams.get(key) ?? (key === 'sprint' ? 'Sprint 25' : '')]));
    filters.limit = '5';
    filters.offset = String(Math.max(0, Number.parseInt(urlParams.get('offset') || '0', 10) || 0));
    setLoading(true);
    setError('');
    getInSprint(filters).then((result) => { if (active) setData(result); })
      .catch((failure) => { if (active) { setData(null); setError(failure.message); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, retry]);

  /** Update URL state and reset pagination when the scope changes. */
  function update(key, value, reset = false) {
    const next = new URLSearchParams(params);
    next.set(key, value);
    if (reset) next.delete('offset');
    setParams(next);
  }

  const story = data?.storyMetrics;
  const totalTests = data ? categories.reduce((sum, category) => sum + (data.testCategories[category] || 0), 0) : 0;
  const totals = data?.defects.totals;
  return (
    <div className="content-wrap">
      <div className="page-heading">
        <div>
          <div className="eyebrow">HTH · FICTIONAL SNAPSHOTS</div>
          <h1>In-Sprint quality</h1>
          <p>Stored examples, not live Jira or automation data.</p>
        </div>
      </div>
      <section className="filter-panel" aria-label="In-sprint filters">
        <div className="filter-grid">
          {fields.map(([key, label]) => (
            <label key={key}>
              {label}
              <select aria-label={label} value={selected[key]} onChange={(event) => update(key, event.target.value, true)}>
                <option value="">All {label.toLowerCase()}s</option>
                {selected[key] && data && !data.options[key].includes(selected[key]) && <option value={selected[key]}>{selected[key]}</option>}
                {(data?.options[key] || (selected[key] ? [selected[key]] : [])).map((value) => <option key={value} value={value}>{value}</option>)}
              </select>
            </label>
          ))}
        </div>
      </section>
      {loading && <p role="status">Loading sprint snapshots…</p>}
      {error && <div role="alert"><p>Could not load sprint snapshots: {error}</p><button type="button" onClick={() => setRetry((value) => value + 1)}>Retry</button></div>}
      {!loading && data && (
        <>
          <Panel title="Story metrics" subtitle="Counts are story occurrences per squad and sprint snapshot; manual includes mixed coverage.">
            <div className="operations-actions" aria-label="Story metric view">
              <button type="button" aria-pressed={storyView === 'stories'} onClick={() => update('storyView', 'stories')}>Stories</button>
              <button type="button" aria-pressed={storyView === 'tickets'} onClick={() => update('storyView', 'tickets')}>Jira Tickets</button>
            </div>
            {storyView === 'tickets' ? <p>Jira Tickets: <strong>{story.tickets}</strong> linked ticket references</p> : (
              <>
                <div className="metric-grid">
                  {[["Total Stories", story.stories], ['Only Automated Tests', story.onlyAutomated], ['Without a Test', story.withoutTest], ['With Manual Tests', story.manual]].map(([label, value]) => <MetricCard key={label} metric={{ label, value: String(value) }} />)}
                </div>
                <p>Coverage distribution: only automated {story.onlyAutomated} · manual {story.manual} · without test {story.withoutTest} · other dispositions {story.other}</p>
                <div aria-label="Story coverage distribution" style={{ display: 'flex', height: 12, overflow: 'hidden' }}>
                  {[['onlyAutomated', 'var(--primary)'], ['manual', 'var(--secondary)'], ['withoutTest', 'var(--error)'], ['other', 'var(--outline)']].map(([key, color]) => <span key={key} style={{ flex: story[key], background: color }} />)}
                </div>
              </>
            )}
          </Panel>
          <Panel title="Test case metrics" subtitle="Unique tests linked to stories in the selected sprint scope." className="detail-panel">
            <div className="operations-actions" aria-label="Test metric view">
              {[['tests', 'Tests In Sprint'], ['automation', 'Automation'], ['trends', 'Jira Trends']].map(([key, label]) => <button key={key} type="button" aria-pressed={testView === key} onClick={() => update('testView', key)}>{label}</button>)}
            </div>
            {testView === 'tests' && <><p>Unique linked tests: <strong>{totalTests}</strong></p><ul>{categories.map((category) => <li key={category}>{category}: {data.testCategories[category] || 0} ({totalTests ? ((data.testCategories[category] || 0) * 100 / totalTests).toFixed(1) : '0.0'}%)</li>)}</ul></>}
            {testView === 'automation' && <p>In-sprint automation: {data.testCategories.Automated || 0} of {totalTests} unique linked tests ({totalTests ? ((data.testCategories.Automated || 0) * 100 / totalTests).toFixed(1) : '0.0'}%).</p>}
            {testView === 'trends' && <>
              <p>Last six recorded program increments for the selected portfolio, project and squad. Sprint does not filter historical PIs.</p>
              {data.trends.length > 0 && <>
                <p>Automation trend: <span style={{ color: 'var(--primary)' }}>■ In-Sprint</span> · <span style={{ color: 'var(--tertiary)' }}>■ Backlog</span> (test counts)</p>
                <svg viewBox="0 0 600 150" role="img" aria-label="Automation backlog and in-sprint counts over the last six recorded PIs" style={{ width: '100%', maxWidth: 600, height: 'auto' }}>
                  {['automationInSprint', 'automationBacklog'].map((key) => {
                    const max = Math.max(1, ...data.trends.flatMap((item) => [item.automationInSprint, item.automationBacklog]));
                    const points = data.trends.map((item, index) => `${20 + index * (560 / Math.max(1, data.trends.length - 1))},${130 - item[key] * 110 / max}`).join(' ');
                    return <polyline key={key} points={points} fill="none" stroke={key === 'automationInSprint' ? 'var(--primary)' : 'var(--tertiary)'} strokeWidth="3" strokeDasharray={key === 'automationBacklog' ? '6 4' : undefined} />;
                  })}
                </svg>
              </>}
              {data.trends.length ? <div className="table-scroll"><table><thead><tr><th>PI</th><th>In-Sprint Automation</th><th>Automation Backlog</th><th>Jira Tickets</th><th>Test Cases</th><th>Stories</th><th>Completed Stories</th></tr></thead><tbody>{data.trends.map((item) => <tr key={item.pi}><td>{item.pi}</td><td>{item.automationInSprint}</td><td>{item.automationBacklog}</td><td>{item.jiraTickets}</td><td>{item.testCases}</td><td>{item.stories}</td><td>{item.completedStories}</td></tr>)}</tbody></table></div> : <p>No PI history matches this scope.</p>}
            </>}
          </Panel>
          <Panel title="Defects by squad" subtitle="Totals cover all matching squads, not just this page." className="detail-panel">
            <div className="table-scroll"><table><thead><tr><th>Squad</th><th>Total Defects</th><th>Open</th><th>Closed</th><th>Without Acher ID</th></tr></thead><tbody>
              {data.defects.items.map((row) => <tr key={row.squad}><td>{row.squad}</td><td>{row.total}</td><td>{row.open}</td><td>{row.closed}</td><td>{row.withoutAcher}</td></tr>)}
              <tr><th scope="row">All matching squads</th><td>{totals.total}</td><td>{totals.open}</td><td>{totals.closed}</td><td>{totals.withoutAcher}</td></tr>
            </tbody></table></div>
            {!totals.squads && <p className="empty-state">No defects match these filters. Change the scope to see examples.</p>}
            <div className="operations-actions">
              <button type="button" disabled={offset === 0} onClick={() => update('offset', String(Math.max(0, offset - 5)))}>Previous squads</button>
              <span>Squads {totals.squads && offset < totals.squads ? offset + 1 : 0}–{Math.min(offset + data.defects.items.length, totals.squads)} of {totals.squads}</span>
              <button type="button" disabled={offset + 5 >= totals.squads} onClick={() => update('offset', String(offset + 5))}>Next squads</button>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
