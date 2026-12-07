/** Browse standard and self-service reports backed by fictional stored records. */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Panel } from '../components/Primitives';
import { getReportCatalog, getReport } from '../data/api';

const formats = ['Excel', 'CSV', 'PDF', 'PowerPoint', 'Power BI'];
const segments = [
  'Insurance',
  'CenterWell',
  'Growth',
  'Corporate Functions',
  'Shared Tech',
];
const pageSize = 10;

/** Render stored values without implying that a missing field is zero. */
function display(value) {
  if (value == null || value === '') return 'Not recorded';
  if (Array.isArray(value))
    return (
      value
        .map((item) =>
          typeof item === 'object' ? `${item.label}: ${item.value}` : item,
        )
        .join('; ') || 'None recorded'
    );
  return String(value);
}

/** Let users select a report, apply exact filters and choose visible columns. */
export default function Reporting() {
  const [params, setParams] = useSearchParams();
  const key = params.get('domain') || 'executive';
  const offsetValue = params.get('offset') || '0';
  const offset =
    /^\d+$/.test(offsetValue) && Number(offsetValue) <= 2147483647
      ? Number(offsetValue)
      : 0;
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);
  const [format, setFormat] = useState('CSV');
  const [message, setMessage] = useState('');
  const definition = catalog?.find((item) => item.key === key);
  const selected = params.getAll('column');
  const columns =
    definition?.columns.filter(
      (column) => !selected.length || selected.includes(column.key),
    ) || [];
  const filterValues =
    definition?.filters.map((filter) => [
      filter.key,
      params.get(filter.key) || '',
    ]) || [];
  const query = new URLSearchParams(filterValues.filter(([, value]) => value));
  query.set('limit', String(pageSize));
  query.set('offset', String(offset));
  const queryString = query.toString();

  useEffect(() => {
    let active = true;
    setCatalogError('');
    getReportCatalog()
      .then((data) => {
        if (active) setCatalog(data);
      })
      .catch((failure) => {
        if (active) setCatalogError(failure.message);
      });
    return () => {
      active = false;
    };
  }, [retry]);

  useEffect(() => {
    if (!definition) return undefined;
    let active = true;
    setLoading(true);
    setResult(null);
    setError('');
    setMessage('');
    getReport(key, Object.fromEntries(new URLSearchParams(queryString)))
      .then((data) => {
        if (active) setResult(data);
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
  }, [key, definition, queryString, retry]);

  /** Update shareable report state and reset pagination when its scope changes. */
  function update(name, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'offset') next.delete('offset');
    setParams(next);
  }

  /** Keep at least one column selected so the report remains readable. */
  function toggleColumn(column) {
    const current = selected.length
      ? selected
      : definition.columns.map((item) => item.key);
    const nextColumns = current.includes(column)
      ? current.filter((item) => item !== column)
      : [...current, column];
    if (!nextColumns.length) return;
    const next = new URLSearchParams(params);
    next.delete('column');
    nextColumns.forEach((item) => next.append('column', item));
    setParams(next);
    setMessage('');
  }

  return (
    <div className="content-wrap">
      <div className="page-heading">
        <div>
          <div className="eyebrow">QUALITY INTELLIGENCE · SAMPLE DATA</div>
          <h1>Reporting and Analytics</h1>
          <p>
            Browse standard reports or tailor a report with filters and columns.
          </p>
        </div>
      </div>
      <p className="scope-note">
        Fictional stored examples, not measured outcomes, live integrations or
        AI predictions. No enterprise totals or unspecified scoring formulas are
        implied.
      </p>
      {catalogError && (
        <div>
          <p role="alert">{catalogError}</p>
          <button
            className="button secondary"
            onClick={() => setRetry((value) => value + 1)}
          >
            Retry
          </button>
        </div>
      )}
      {!catalog && !catalogError && (
        <p role="status">Loading report catalog…</p>
      )}
      {catalog && (
        <>
          <Panel
            title="Report domains"
            subtitle="Select a standard report; each link opens its own shareable view."
          >
            <nav
              className="operations-list operations-actions"
              aria-label="Report domains"
            >
              {catalog.map((item) => (
                <Link
                  key={item.key}
                  to={`/reports?domain=${encodeURIComponent(item.key)}`}
                  aria-current={item.key === key ? 'page' : undefined}
                >
                  {item.name}
                </Link>
              ))}
            </nav>
          </Panel>
          {!definition ? (
            <p role="alert">Report unavailable. Select a domain above.</p>
          ) : (
            <Panel
              title={`${definition.name} report`}
              subtitle={definition.description}
              className="detail-panel"
            >
              <div className="operations-list">
                <form
                  className="filter-panel"
                  onSubmit={(event) => event.preventDefault()}
                >
                  <div className="filter-grid">
                    {definition.filters.map((filter) => (
                      <label key={filter.key}>
                        {filter.label}
                        {filter.key === 'segment' ? (
                          <select
                            value={params.get(filter.key) || ''}
                            onChange={(event) =>
                              update(filter.key, event.target.value)
                            }
                          >
                            <option value="">All segments</option>
                            {segments.map((segment) => (
                              <option key={segment}>{segment}</option>
                            ))}
                          </select>
                        ) : filter.key === 'automation' ? (
                          <select
                            value={params.get(filter.key) || ''}
                            onChange={(event) =>
                              update(filter.key, event.target.value)
                            }
                          >
                            <option value="">All automation statuses</option>
                            <option>Automated</option>
                            <option>Manual</option>
                          </select>
                        ) : (
                          <input
                            value={params.get(filter.key) || ''}
                            maxLength={64}
                            onChange={(event) =>
                              update(filter.key, event.target.value)
                            }
                            placeholder={
                              filter.key === 'applicationId'
                                ? 'APP-101'
                                : 'Exact status'
                            }
                          />
                        )}
                      </label>
                    ))}
                  </div>
                </form>
                <fieldset>
                  <legend>Visible columns</legend>
                  <div className="operations-actions">
                    {definition.columns.map((column) => (
                      <label key={column.key}>
                        <input
                          type="checkbox"
                          checked={columns.some(
                            (item) => item.key === column.key,
                          )}
                          onChange={() => toggleColumn(column.key)}
                        />{' '}
                        {column.label}
                      </label>
                    ))}
                  </div>
                </fieldset>
                {loading && <p role="status">Loading report records…</p>}
                {error && (
                  <div>
                    <p role="alert">{error}</p>
                    <button
                      className="button secondary"
                      onClick={() => setRetry((value) => value + 1)}
                    >
                      Retry
                    </button>
                  </div>
                )}
                {result && (
                  <>
                    {result.items.length === 0 ? (
                      <p>No matching records on this page.</p>
                    ) : (
                      <div className="table-scroll">
                        <table>
                          <thead>
                            <tr>
                              {columns.map((column) => (
                                <th scope="col" key={column.key}>
                                  {column.label}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {result.items.map((row) => (
                              <tr key={row.id}>
                                {columns.map((column) => (
                                  <td key={column.key}>
                                    {display(row[column.key])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    <div
                      className="panel-foot operations-actions"
                      aria-label="Report pagination"
                    >
                      <span>
                        {result.items.length
                          ? `${offset + 1}–${offset + result.items.length} of ${result.total}`
                          : `0 shown · ${result.total} matching`}
                      </span>
                      <button
                        className="button secondary"
                        disabled={offset === 0}
                        onClick={() =>
                          update(
                            'offset',
                            String(Math.max(0, offset - pageSize)),
                          )
                        }
                      >
                        Previous
                      </button>
                      <button
                        className="button secondary"
                        disabled={offset + pageSize >= result.total}
                        onClick={() =>
                          update('offset', String(offset + pageSize))
                        }
                      >
                        Next
                      </button>
                    </div>
                    <div className="operations-actions report-export">
                      <label>
                        Export format{' '}
                        <select
                          value={format}
                          onChange={(event) => {
                            setFormat(event.target.value);
                            setMessage('');
                          }}
                        >
                          {formats.map((item) => (
                            <option key={item}>{item}</option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="button secondary"
                        onClick={() =>
                          setMessage(
                            `Simulation: would export ${result.items.length} rows from this page as ${format}. No file or external connection was created.`,
                          )
                        }
                      >
                        Simulate export
                      </button>
                    </div>
                    <p role="status">{message}</p>
                  </>
                )}
              </div>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
