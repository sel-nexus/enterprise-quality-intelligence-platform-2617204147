/** Render reusable overview panels and semantic status indicators. */
import PropTypes from 'prop-types';

/** Group related content inside a bordered surface. */
export function Panel({ title, subtitle, action, children, className = '' }) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
Panel.propTypes = { title: PropTypes.string.isRequired, subtitle: PropTypes.string, action: PropTypes.node, children: PropTypes.node, className: PropTypes.string };

/** Display a compact example metric and its interpreted trend. */
export function MetricCard({ metric }) {
  return (
    <article className="metric-card">
      <div className="metric-label">{metric.label}</div>
      <div className="metric-value">{metric.value}<small>{metric.unit}</small></div>
      {metric.change && <div className={`metric-change ${metric.direction}`}>{metric.change} <span>{metric.note || 'vs. prior period'}</span></div>}
    </article>
  );
}
MetricCard.propTypes = { metric: PropTypes.shape({ label: PropTypes.string.isRequired, value: PropTypes.string.isRequired, unit: PropTypes.string, change: PropTypes.string, direction: PropTypes.string, note: PropTypes.string }).isRequired };

/** Identify an illustrative priority without relying on color alone. */
export function Status({ children, tone = 'neutral' }) {
  return <span className={`status ${tone}`}>{children}</span>;
}
Status.propTypes = { children: PropTypes.node.isRequired, tone: PropTypes.string };
