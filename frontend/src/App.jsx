/** Route the implemented overview and show an honest unknown-route state. */
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { Shell } from './components/Shell';
import Overview from './pages/Overview';
import Applications from './pages/Applications';
import Testing from './pages/Testing';
import Quality from './pages/Quality';
import Demand from './pages/Demand';
import Platform from './pages/Platform';
import { personaViews } from './data/fixtures';
import { useParams } from 'react-router-dom';

/** Restrict overview routes to the implemented persona views. */
function OverviewRoute() {
  const { view } = useParams();
  if (view && !Object.values(personaViews).some((item) => item.path === view)) {
    return <div className="content-wrap"><h1>Workspace unavailable</h1><p>This demo slice only includes the overview.</p><Link to="/">Return to overview</Link></div>;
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
            <Route path="/applications/:appId" element={<Applications />} />
            <Route path="/hth" element={<Testing view="home" />} />
            <Route path="/hth/in-sprint" element={<Testing view="sprint" />} />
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
            <Route path="/administration" element={<Platform view="admin" />} />
            <Route path="/profile" element={<Platform view="profile" />} />
            <Route path="/demand" element={<Demand />} />
            <Route path="/demand/:view" element={<Demand />} />
            <Route path="/demand/:view/:section" element={<Demand />} />
            <Route path="*" element={<div className="content-wrap"><h1>Workspace unavailable</h1><p>This demo slice only includes the overview.</p><Link to="/">Return to overview</Link></div>} />
          </Routes>
        </Shell>
      </WorkspaceProvider>
    </BrowserRouter>
  );
}
