/** Keep linked operational examples and local-only mutations together. */
import { useEffect, useState } from 'react';
import { segmentExamples } from './fixtures';
import { canSaveAction } from './store';

/** @typedef {{id: string, name: string, segment: string, owner: string, criticality: string, lifecycle: string, score: number}} Application */
/** @typedef {{id: string, name: string, applicationId: string, suiteId: string, status: string, automation: string}} TestAsset */

export const OPERATIONS_KEY = 'eqip.operations.v1';

const owners = ['Maya Patel', 'Jordan Lee', 'Avery Brooks', 'Morgan Davis', 'Riley Chen'];
const technologies = ['Java, Azure', 'React, Node', 'Java, Kafka', '.NET, Azure', 'Python, OAuth'];
const types = ['Regression', 'API', 'Smoke', 'Accessibility', 'Security'];

/** Create a fresh set of related records from the shared segment examples. */
export function seedOperations() {
  const applications = segmentExamples.map((example, index) => ({
    id: `APP-${101 + index}`, name: example.application, segment: example.segment,
    owner: owners[index], capability: example.productArea, lifecycle: index === 2 ? 'Pre-Prod' : 'Production',
    criticality: example.risk, score: [84, 79, 68, 88, 82][index], technology: technologies[index],
    environment: example.environment, release: example.release, governance: example.governance,
    updated: '2025-05-12', description: `${example.productArea} delivery and quality services.`,
  }));
  const suites = applications.map((app, index) => ({
    id: `SUITE-${201 + index}`, applicationId: app.id, name: segmentExamples[index].testAsset,
    owner: app.owner, frequency: 'Weekly', environment: app.environment, approval: 'Approved',
    data: 'Masked sample data', release: app.release,
  }));
  const tests = applications.flatMap((app, index) => [0, 1, 2, 3].map((item) => ({
    id: `TC-${1000 + index * 4 + item}`, applicationId: app.id, suiteId: suites[index].id,
    name: `${app.capability} ${['core journey', 'boundary validation', 'error handling', 'access check'][item]}`,
    type: item === 0 ? types[index] : ['Functional', 'Negative', 'Security'][item - 1],
    automation: item < 2 ? 'Automated' : 'Manual', owner: app.owner,
    priority: item === 0 ? 'High' : 'Medium', status: 'Active', approval: 'Approved', requirement: `STORY-${310 + index * 4 + item}`,
  })));
  const executions = suites.map((suite, index) => ({
    id: `EX-${501 + index}`, suiteId: suite.id, applicationId: suite.applicationId,
    status: ['Passed', 'Passed', 'Blocked', 'Passed', 'Failed'][index], environment: suite.environment,
    date: `2025-05-${String(12 - index).padStart(2, '0')}`, duration: `${14 + index * 3} min`,
    trigger: index % 2 ? 'Scheduled' : 'Pipeline', build: `#${184 - index}`, executor: suite.owner,
    failure: index === 2 ? 'Environment unavailable' : index === 4 ? 'Access check failed' : 'None recorded',
  }));
  const schedules = [{ id: 'SCH-1', name: 'Claims weekly regression', applicationId: applications[0].id, suiteId: suites[0].id, environment: 'QA', frequency: 'Weekly', time: '08:00', timezone: 'America/New_York', status: 'Active', owner: owners[0] }];
  return { applications, suites, tests, executions, schedules };
}

/** Filter application records by search and selected inventory controls. */
export function filterApplications(applications, filters = {}) {
  const query = (filters.search || '').trim().toLowerCase();
  return applications.filter((app) =>
    (!query || [app.id, app.name, app.owner, app.technology].some((value) => value.toLowerCase().includes(query))) &&
    ['segment', 'capability', 'lifecycle', 'criticality'].every((key) => !filters[key] || filters[key] === 'All' || app[key] === filters[key]) &&
    (!filters.quality || filters.quality === 'All' || (filters.quality === 'Below 70' ? app.score > 0 && app.score < 70 : app.score >= 70)));
}


/** Create a schedule with an existing application and its own suite. */
export function addSchedule(state, input, persona) {
  if (!canSaveAction(persona)) throw new Error('This persona cannot change schedules.');
  const schedule = validateSchedule(state, input);
  return { ...state, schedules: [...state.schedules, { ...schedule, id: `SCH-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, status: 'Active', owner: persona }] };
}

/** Validate the editable schedule fields and linked suite. */
function validateSchedule(state, input) {
  if (!input.name?.trim() || !input.environment?.trim() || !input.time || !input.frequency || !input.timezone?.trim()) throw new Error('Complete all schedule fields.');
  if (!state.applications.some((app) => app.id === input.applicationId) || !state.suites.some((suite) => suite.id === input.suiteId && suite.applicationId === input.applicationId)) throw new Error('Select a suite belonging to the application.');
  if (!['Daily', 'Weekly', 'Monthly'].includes(input.frequency) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(input.time)) throw new Error('Choose a valid frequency and time.');
  try { new Intl.DateTimeFormat('en', { timeZone: input.timezone.trim() }); } catch { throw new Error('Choose a valid time zone.'); }
  return { name: input.name.trim(), applicationId: input.applicationId, suiteId: input.suiteId, environment: input.environment.trim(), frequency: input.frequency, time: input.time, timezone: input.timezone.trim() };
}

/** Update a schedule while preserving its identity, status, and owner. */
export function editSchedule(state, id, input, persona) {
  if (!canSaveAction(persona)) throw new Error('This persona cannot change schedules.');
  if (!state.schedules.some((item) => item.id === id)) throw new Error('Schedule not found.');
  const fields = validateSchedule(state, input);
  return { ...state, schedules: state.schedules.map((item) => item.id === id ? { ...item, ...fields } : item) };
}

/** Change or delete a known schedule without running a real scheduler. */
export function changeSchedule(state, id, action, persona) {
  if (!canSaveAction(persona)) throw new Error('This persona cannot change schedules.');
  const schedule = state.schedules.find((item) => item.id === id);
  if (!schedule) throw new Error('Schedule not found.');
  if (!['pause', 'resume', 'disable', 'delete'].includes(action)) throw new Error('Unknown schedule action.');
  if (action === 'delete') return { ...state, schedules: state.schedules.filter (item => item.id !== id) };
  const status = { pause: 'Paused', resume: 'Active', disable: 'Disabled' }[action];
  return { ...state, schedules: state.schedules.map((item) => item.id === id ? { ...item, status } : item) };
}

/** Validate editable asset fields and relationships. */
function validateAsset(state, input) {
  const text = (value) => typeof value === 'string' ? value.trim() : '';
  const name = text(input.name);
  const owner = text(input.owner);
  const requirement = text(input.requirement);
  const type = text(input.type);
  if (!name || !owner || !requirement || !type) throw new Error('Name, type, owner and linked story are required.');
  if (!state.applications.some((app) => app.id === input.applicationId) || !state.suites.some((suite) => suite.id === input.suiteId && suite.applicationId === input.applicationId)) throw new Error('Select a suite belonging to the application.');
  if (!['Automated', 'Manual'].includes(input.automation) || !['High', 'Medium', 'Low'].includes(input.priority)) throw new Error('Choose a valid disposition and priority.');
  return { name, owner, requirement, type, applicationId: input.applicationId, suiteId: input.suiteId, automation: input.automation, priority: input.priority };
}

/** Create or edit a draft asset, requiring a fresh approval after edits. */
export function saveTestAsset(state, input, persona, id = null) {
  if (!canSaveAction(persona)) throw new Error('This persona cannot change test assets.');
  const existing = id && state.tests.find((item) => item.id === id);
  if (id && !existing) throw new Error('Test asset not found.');
  if (existing?.status === 'Retired') throw new Error('Retired test assets cannot be edited.');
  const fields = validateAsset(state, input);
  if (state.tests.some((item) => item.id !== id && item.name.toLowerCase() === fields.name.toLowerCase() && item.applicationId === fields.applicationId)) throw new Error('A test asset with this name already exists for this application.');
  if (existing) return { ...state, tests: state.tests.map((item) => item.id === id ? { ...item, ...fields, approval: 'Draft' } : item) };
  const asset = { ...fields, id: `TC-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, status: 'Active', approval: 'Draft' };
  return { ...state, tests: [...state.tests, asset] };
}

/** Approve, clone, or retire an existing local test asset. */
export function changeTestAsset(state, id, action, persona) {
  if (!canSaveAction(persona)) throw new Error('This persona cannot change test assets.');
  const asset = state.tests.find((item) => item.id === id);
  if (!asset) throw new Error('Test asset not found.');
  if (!['approve', 'clone', 'retire'].includes(action)) throw new Error('Unknown test asset action.');
  if (action !== 'clone' && asset.status === 'Retired') throw new Error('Test asset is retired.');
  if (action === 'clone') {
    let name = `${asset.name} copy`;
    let number = 2;
    while (state.tests.some((item) => item.applicationId === asset.applicationId && item.name.toLowerCase() === name.toLowerCase())) name = `${asset.name} copy ${number++}`;
    return saveTestAsset(state, { ...asset, name }, persona);
  }
  return { ...state, tests: state.tests.map((item) => item.id === id ? { ...item, ...(action === 'approve' ? { approval: 'Approved' } : { status: 'Retired' }) } : item) };
}

/** Derive explicitly illustrative build history and test results for a run. */
export function executionDetails(state, execution) {
  const tests = state.tests.filter((item) => item.suiteId === execution.suiteId);
  const base = Number(String(execution.build).replace(/\D/g, '')) || 100;
  const history = Array.from({ length: 24 }, (_, index) => ({ build: `#${base - index}`, status: index === 0 ? execution.status : index % 7 === 0 ? 'Failed' : index % 11 === 0 ? 'Blocked' : 'Passed' }));
  const results = tests.map((item, index) => {
    const status = execution.status === 'Failed' && index === tests.length - 1 ? 'FAILED' : execution.status === 'Blocked' ? 'ERROR' : 'PASSED';
    return { id: item.id, name: item.name, requirement: item.requirement, status, analysis: status === 'PASSED' ? 'Not Started' : 'In Progress', error: status === 'PASSED' ? 'None' : execution.failure };
  });
  return { history, results };
}

/** Reject malformed saved snapshots before components consume their fields. */
function validSnapshot(value) {
  if (!value || !['applications', 'suites', 'tests', 'executions', 'schedules'].every((key) => Array.isArray(value[key]))) return false;
  const text = (record, fields) => record && fields.every((key) => typeof record[key] === 'string' && record[key].trim());
  const unique = (records) => new Set(records.map((item) => item?.id)).size === records.length;
  if (!['applications', 'suites', 'tests', 'executions', 'schedules'].every((key) => unique(value[key]))) return false;
  if (!value.applications.every((item) => text(item, ['id', 'name', 'segment', 'owner', 'capability', 'lifecycle', 'criticality', 'technology', 'environment', 'release', 'governance', 'updated', 'description']) && Number.isFinite(item.score))) return false;
  if (!value.suites.every((item) => text(item, ['id', 'applicationId', 'name', 'owner', 'frequency', 'environment', 'approval', 'data', 'release']) && value.applications.some((app) => app.id === item.applicationId))) return false;
  const linked = (item) => value.suites.some((suite) => suite.id === item.suiteId && suite.applicationId === item.applicationId);
  if (!value.tests.every((item) => text(item, ['id', 'name', 'applicationId', 'suiteId', 'type', 'automation', 'owner', 'priority', 'status', 'requirement']) && linked(item) && ['Active', 'Retired'].includes(item.status) && ['Manual', 'Automated'].includes(item.automation) && (!item.approval || ['Draft', 'Approved'].includes(item.approval)))) return false;
  if (!value.executions.every((item) => text(item, ['id', 'applicationId', 'suiteId', 'status', 'environment', 'date', 'duration', 'trigger', 'build', 'executor', 'failure']) && linked(item))) return false;
  return value.schedules.every((item) => text(item, ['id', 'name', 'applicationId', 'suiteId', 'environment', 'frequency', 'time', 'timezone', 'status', 'owner']) && linked(item) && ['Active', 'Paused', 'Disabled'].includes(item.status));
}

/** Read a saved snapshot or restore the bundled examples if it is invalid. */
export function loadOperations(storage) {
  try {
    const raw = storage?.getItem(OPERATIONS_KEY);
    if (!raw) return seedOperations();
    const value = JSON.parse(raw);
    if (validSnapshot(value)) return value;
  } catch {
    return seedOperations();
  }
  return seedOperations();
}

/** Persist a snapshot and report whether storage accepted the write. */
export function saveOperations(storage, state) {
  try {
    if (!storage || !validSnapshot(state)) return false;
    storage.setItem(OPERATIONS_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

/** Safely obtain storage when a browser blocks access. */
function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

/** Load and persist operations for the currently mounted workspace. */
export function useOperations() {
  const [data, setData] = useState(() => loadOperations(browserStorage()));
  const [available, setAvailable] = useState(true);
  useEffect(() => { setAvailable(saveOperations(browserStorage(), data)); }, [data]);
  return { data, setData, available };
}
