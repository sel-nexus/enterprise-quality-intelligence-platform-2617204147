/** Route the implemented overview and show an honest unknown-route state. */
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { WorkspaceProvider } from './context/WorkspaceContext';
import { Shell } from './components/Shell';
import Overview from './pages/Overview';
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
            <Route path="*" element={<div className="content-wrap"><h1>Workspace unavailable</h1><p>This demo slice only includes the overview.</p><Link to="/">Return to overview</Link></div>} />
          </Routes>
        </Shell>
      </WorkspaceProvider>
    </BrowserRouter>
  );
}
