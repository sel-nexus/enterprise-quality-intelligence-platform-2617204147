/** Render the responsive shell and simulated workspace controls. */
import { useState } from 'react';
import PropTypes from 'prop-types';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, ChevronRight, CircleHelp, LayoutDashboard, Menu, PanelLeftClose, Search, Sparkles } from 'lucide-react';
import { navGroups, navOther, personas, segments } from '../data/fixtures';
import { useWorkspace } from '../context/WorkspaceContext';
import { personaLanding } from '../data/store';

const operationalLinks = {
  Applications: '/applications', 'HTH Home': '/hth', 'In-Sprint View': '/hth/in-sprint',
  'Test Cases': '/hth/tests', Executions: '/hth/executions', Schedules: '/hth/schedules', 'Release Readiness': '/hth/releases',
  'Governance & Compliance': '/governance', 'Quality Intelligence': '/quality-intelligence',
  'AI Agent Workforce': '/ai-agents', 'Enterprise Knowledge Graph': '/knowledge-graph',
  'Test Data Management': '/test-data', Administration: '/administration', 'My Profile': '/profile',
  'Demand Home': '/demand', 'Demand Pipeline': '/demand/pipeline', 'Demand Intake': '/demand/intake',
  'Demand Inventory': '/demand/inventory', 'Portfolio Demand': '/demand/portfolio',
  Approvals: '/demand/approvals', 'Reports & Analytics': '/demand/reports',
};

/** Present navigation without implying future workspaces already exist. */
export function Shell({ children }) {
  const { workspace, update, storageAvailable } = useWorkspace();
  const [open, setOpen] = useState({});
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <div className={`app-shell ${workspace.collapsed ? 'is-collapsed' : ''}`}>
      <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Workspace navigation">
        <div className="brand-row">
          <Link to="/" className="brand" onClick={() => setMobileOpen(false)}>
            <span className="brand-name">EQIP<span className="brand-dot">.</span></span>
            <span className="brand-caption">QUALITY INTELLIGENCE</span>
          </Link>
          <button className="icon-button nav-collapse" aria-label={workspace.collapsed ? 'Expand navigation' : 'Collapse navigation'} onClick={() => update({ collapsed: !workspace.collapsed })}>
            <PanelLeftClose size={18} aria-hidden="true" />
          </button>
          <button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMobileOpen(false)}>×</button>
        </div>
        <div className="sidebar-body">
          <div className="nav-caption">WORKSPACE</div>
          <Link className={`nav-item ${location.pathname === '/' || location.pathname.startsWith('/overview/') ? 'active' : ''}`} to={personaLanding(workspace.persona)} onClick={() => setMobileOpen(false)} aria-current={location.pathname === '/' || location.pathname.startsWith('/overview/') ? 'page' : undefined}>
            <LayoutDashboard size={17} aria-hidden="true" />
            <span>Overview</span>
          </Link>
          <div className="nav-caption">PLATFORM</div>
          {navGroups.map((group) => {
            const activeGroup = group.label === 'Application Master' ? location.pathname.startsWith('/applications') : group.label === 'Demand Management' ? location.pathname.startsWith('/demand') : group.label === 'HTH' && (/^\/(hth|executions|test-suites)(\/|$)/.test(location.pathname));
            const expanded = open[group.label] ?? activeGroup;
            return <div key={group.label}>
              <button className={`nav-item nav-group ${activeGroup ? 'active' : ''}`} aria-expanded={Boolean(expanded)} onClick={() => { if (workspace.collapsed) update({ collapsed: false }); setOpen((value) => ({ ...value, [group.label]: !expanded })); }}>
                <span className="nav-marker" aria-hidden="true">◇</span>
                <span>{group.label}</span>
                {expanded ? <ChevronDown size={15} aria-hidden="true" /> : <ChevronRight size={15} aria-hidden="true" />}
              </button>
              {expanded && <ul className="subnav">{group.items.map((item) => <li key={item}>{operationalLinks[item] ? <Link to={operationalLinks[item]} aria-current={location.pathname === operationalLinks[item] ? 'page' : undefined} onClick={() => setMobileOpen(false)}>{item}</Link> : <>{item} <span>· upcoming</span></>}</li>)}</ul>}
            </div>;
          })}
          {navOther.map((item) => operationalLinks[item] ? <Link className={`nav-item ${location.pathname.startsWith(operationalLinks[item]) ? 'active' : ''}`} key={item} to={operationalLinks[item]} onClick={() => setMobileOpen(false)}><span className="nav-marker" aria-hidden="true">◇</span><span>{item}</span></Link> : <div className="nav-item unavailable" key={item}><span className="nav-marker" aria-hidden="true">◇</span><span>{item}</span><span className="soon">Soon</span></div>)}
        </div>
        <div className="sidebar-footer"><span className="online-dot" /> Simulated workspace <small>Local demo</small></div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={20} aria-hidden="true" /></button>
          <div className="topbar-title"><strong>{location.pathname.startsWith('/demand') ? 'Demand Management' : location.pathname.startsWith('/applications') ? 'Application Master' : /^\/(hth|executions|test-suites)(\/|$)/.test(location.pathname) ? 'Humana Test Harness' : /^\/(ai-agents|knowledge-graph|test-data|integrations|quality-intelligence|administration|profile)(\/|$)/.test(location.pathname) ? 'Platform workspace' : 'Enterprise overview'}</strong><span>Quality intelligence workspace</span></div>
          <div className="topbar-actions">
            <label className="segment-control"><span className="sr-only">Segment</span><select value={workspace.segment} onChange={(event) => update({ segment: event.target.value })}><option>All segments</option>{segments.map((segment) => <option key={segment.name}>{segment.name}</option>)}</select></label>
            <button className="icon-button" aria-label="Help" aria-expanded={showHelp} onClick={() => setShowHelp(!showHelp)}><CircleHelp size={19} aria-hidden="true" /></button>
            <button className="icon-button notification-button" aria-label="Notifications" aria-expanded={showNotifications} onClick={() => { setShowNotifications(!showNotifications); update({ notificationsRead: true }); }}><Bell size={19} aria-hidden="true" />{!workspace.notificationsRead && <span className="notification-dot" />}</button>
            <div className="persona-control"><span className="avatar" aria-hidden="true">DE</span><label><span>Demo persona</span><select aria-label="Demo persona" value={workspace.persona} onChange={(event) => { update({ persona: event.target.value }); navigate(personaLanding(event.target.value)); }}>{personas.map((item) => <option value={item.id} key={item.id}>{item.role}</option>)}</select></label></div>
          </div>
          {showNotifications && <div className="header-popover" role="status"><strong>Notifications</strong><p>Sample: 4 releases need a readiness review. No messages are sent.</p></div>}
          {showHelp && <div className="header-popover help-popover" role="status"><strong>About this demo</strong><p>Fictional platform and application records are stored in MongoDB. Personas are not authentication or security; agents and integrations are simulated.</p></div>}
        </header>
        <div className="demo-bar"><Sparkles size={15} aria-hidden="true" /><span>DEMONSTRATION MODE</span> · Sample data only. No live systems are connected.</div>
        {!storageAvailable && <div className="storage-warning" role="status">Browser storage is unavailable. Changes last only for this session.</div>}
        <main id="main-content">{children}</main>
        <footer>EQIP <span>Enterprise Quality Intelligence Platform</span><span>Simulated data · No live connections</span></footer>
      </div>
    </div>
  );
}
Shell.propTypes = { children: PropTypes.node.isRequired };
