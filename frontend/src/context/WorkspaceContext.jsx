/** Provide the local-only persona and preferences to the shell and overview. */
import { createContext, useContext, useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { loadWorkspace, normalizeWorkspace, saveWorkspace, toggleSavedAction } from '../data/store';

const WorkspaceContext = createContext(null);

/** Obtain browser storage safely when access itself is restricted. */
function browserStorage() {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Share validated workspace state and persist changes best-effort. */
export function WorkspaceProvider({ children }) {
  const [workspace, setWorkspace] = useState(() => loadWorkspace(browserStorage()));
  const [storageAvailable, setStorageAvailable] = useState(true);
  useEffect(() => {
    setStorageAvailable(saveWorkspace(browserStorage(), workspace));
  }, [workspace]);
  const update = (patch) => setWorkspace((previous) => normalizeWorkspace({ ...previous, ...patch }));
  const toggleSaved = (id) => setWorkspace((previous) => toggleSavedAction(previous, id));
  return (
    <WorkspaceContext.Provider value={{ workspace, update, toggleSaved, storageAvailable }}>
      {children}
    </WorkspaceContext.Provider>
  );
}
WorkspaceProvider.propTypes = { children: PropTypes.node.isRequired };

/** Read the current demonstration workspace. */
export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('WorkspaceProvider is required');
  return context;
}
