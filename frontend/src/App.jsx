/** Route the implemented overview and show an honest unknown-route state. */
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { Shell } from './components/Shell';
import Overview from './pages/Overview';
import Applications from './pages/Applications';
import ApplicationMaster from './pages/ApplicationMaster';
import Testing from './pages/Testing';
import InSprint from './pages/InSprint';
import HthWorkspaces from './pages/HthWorkspaces';
import Quality from './pages/Quality';
import Demand from './pages/Demand';
import Platform from './pages/Platform';
import EqeLog from './pages/EqeLog';
import Reporting from './pages/Reporting';
import Environments from './pages/Environments';
import Profile from './pages/Profile';
import Bookmarks from './pages/Bookmarks';
import Administration from './pages/Administration';
import { personaViews } from './data/fixtures';
import { useParams } from 'react-router-dom';

/** Restrict overview routes to the implemented persona views. */
function OverviewRoute() {
  const { view } = useParams();
  if (view && !Object.values(personaViews).some((item) => item.path === view)) {
    return <div className="content-wrap"><h1>Workspace unavailable</h1><p>The requested workspace could not be found. Use the navigation to choose an available workspace.</p><Link to="/">Return to overview</Link></div>;
  }
  return <Overview />;
}

/** Compose the single router and shared local workspace. */
export default function App() {
  return (
    <BrowserRouter>
      <WorkspaceProvider>
        <Shell>
          <Routes>
            <Route path="/" element={<OverviewRoute />} />
            <Route path="/overview/:view" element={<OverviewRoute />} />
            <Route path="/applications" element={<Applications />} />
            <Route path="/applications/apis-services" element={<ApplicationMaster view="apis" />} />
            <Route path="/applications/technologies" element={<ApplicationMaster view="technologies" />} />
            <Route path="/applications/dependencies" element={<ApplicationMaster view="dependencies" />} />
            <Route path="/applications/ownership" element={<ApplicationMaster view="ownership" />} />
            <Route path="/applications/:appId" element={<Applications />} />
            <Route path="/environments" element={<Environments />} />
            <Route path="/hth" element={<Testing view="home" />} />
            <Route path="/hth/analytics" element={<HthWorkspaces view="analytics" />} />
            <Route path="/hth/application-view" element={<HthWorkspaces view="applications" />} />
            <Route path="/hth/triage" element={<HthWorkspaces view="triage" />} />
            <Route path="/hth/executions-triage" element={<HthWorkspaces view="executions" />} />
            <Route path="/hth/my-assignments" element={<HthWorkspaces view="assignments" />} />
            <Route path="/hth/ai-in-testing" element={<HthWorkspaces view="ai" />} />
            <Route path="/hth/defects" element={<HthWorkspaces view="defects" />} />
            <Route path="/hth/unit-tests" element={<HthWorkspaces view="units" />} />
            <Route path="/hth/configurations" element={<HthWorkspaces view="configurations" />} />
            <Route path="/hth/favorites" element={<HthWorkspaces view="favorites" />} />
            <Route path="/hth/docs" element={<HthWorkspaces view="docs" />} />
            <Route path="/eqe-log" element={<EqeLog />} />
            <Route path="/reports" element={<Reporting />} />
            <Route path="/hth/in-sprint" element={<InSprint />} />
            <Route path="/hth/tests" element={<Testing view="tests" />} />
            <Route path="/hth/executions" element={<Testing view="executions" />} />
            <Route path="/hth/schedules" element={<Testing view="schedules" />} />
            <Route path="/test-suites/:suiteId" element={<Testing view="suite" />} />
            <Route path="/executions/:executionId" element={<Testing view="execution" />} />
            <Route path="/hth/releases" element={<Quality view="releases" />} />
            <Route path="/releases/:releaseId" element={<Quality view="release" />} />
            <Route path="/governance" element={<Quality view="governance" />} />
            <Route path="/governance/:procedureId" element={<Quality view="procedure" />} />
            <Route path="/post-deployment" element={<Quality view="outcomes" />} />
            <Route path="/ai-agents" element={<Platform view="agents" />} />
            <Route path="/knowledge-graph" element={<Platform view="graph" />} />
            <Route path="/test-data" element={<Platform view="data" />} />
            <Route path="/integrations" element={<Platform view="integrations" />} />
            <Route path="/quality-intelligence" element={<Platform view="insights" />} />
            <Route path="/administration" element={<Administration />} />
            <Route path="/bookmarks" element={<Bookmarks />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/demand" element={<Demand />} />
            <Route path="/demand/:view" element={<Demand />} />
            <Route path="/demand/:view/:section" element={<Demand />} />
            <Route path="*" element={<div className="content-wrap"><h1>Workspace unavailable</h1><p>The requested workspace could not be found. Use the navigation to choose an available workspace.</p><Link to="/">Return to overview</Link></div>} />
          </Routes>
        </Shell>
      </WorkspaceProvider>
    </BrowserRouter>
  );
}
