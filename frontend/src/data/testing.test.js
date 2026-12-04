/** Exercise operational record relationships, validation and persistence. */
import { describe, expect, it } from 'vitest';
import { addSchedule, changeSchedule, filterApplications, loadOperations, OPERATIONS_KEY, saveOperations, seedOperations } from './testing';

describe('linked operational examples', () => {
  it('connects tests and executions to their application and suite', () => {
    const data = seedOperations();
    expect(data.applications.length).toBeGreaterThan(2);
    for (const item of [...data.tests, ...data.executions]) {
      expect(data.suites.find((suite) => suite.id === item.suiteId)?.applicationId).toBe(item.applicationId);
      expect(data.applications.some((app) => app.id === item.applicationId)).toBe(true);
    }
  });

  it('filters by text, lifecycle, criticality and quality without changing the input', () => {
    const data = seedOperations();
    expect(filterApplications(data.applications, { search: 'maya', criticality: 'High' }).map((app) => app.name)).toEqual(['Claims Hub']);
    expect(filterApplications(data.applications, { search: 'nothing' })).toEqual([]);
    expect(filterApplications(data.applications, { lifecycle: 'Pre-Prod', quality: 'Below 70' }).map((app) => app.name)).toEqual(['Member Enrollment']);
    expect(data.applications).toHaveLength(5);
  });


  it('creates, pauses, resumes, disables and deletes schedules with linked suites', () => {
    const data = seedOperations();
    const input = { name: 'Nightly claims', applicationId: data.applications[0].id, suiteId: data.suites[0].id, environment: 'QA', frequency: 'Daily', time: '09:30', timezone: 'America/New_York' };
    let updated = addSchedule(data, input, 'Quality Engineer');
    const id = updated.schedules.at(-1).id;
    expect(updated.schedules.at(-1)).toMatchObject({ ...input, status: 'Active' });
    for (const [action, status] of [['pause', 'Paused'], ['resume', 'Active'], ['disable', 'Disabled']]) {
      updated = changeSchedule(updated, id, action, 'Quality Engineer');
      expect(updated.schedules.find((item) => item.id === id).status).toBe(status);
    }
    updated = changeSchedule(updated, id, 'delete', 'Quality Engineer');
    expect(updated.schedules.some((item) => item.id === id)).toBe(false);
    expect(data.schedules).toHaveLength(1);
    expect(() => addSchedule(data, { ...input, suiteId: data.suites[1].id }, 'Quality Engineer')).toThrow(/belonging/);
    expect(() => addSchedule(data, { ...input, time: '99:00' }, 'Quality Engineer')).toThrow(/valid/);
    expect(() => addSchedule(data, { ...input, name: '' }, 'Quality Engineer')).toThrow(/Complete/);
    expect(() => addSchedule(data, input, 'Read Only User')).toThrow(/cannot change/);
    expect(() => changeSchedule(data, 'missing', 'pause', 'Quality Engineer')).toThrow(/not found/);
    expect(() => changeSchedule(data, data.schedules[0].id, 'bogus', 'Quality Engineer')).toThrow(/Unknown/);
    expect(() => changeSchedule(data, data.schedules[0].id, 'delete', 'Read Only User')).toThrow(/cannot change/);
  });

  it('round-trips local storage and recovers from unavailable or malformed values', () => {
    const memory = new Map();
    const storage = { getItem: (key) => memory.get(key), setItem: (key, value) => memory.set(key, value) };
    const data = seedOperations();
    data.schedules[0].status = 'Paused';
    expect(saveOperations(storage, data)).toBe(true);
    expect(loadOperations(storage).schedules[0].status).toBe('Paused');
    memory.set(OPERATIONS_KEY, '{broken');
    expect(loadOperations(storage).schedules[0].status).toBe('Active');
    memory.set(OPERATIONS_KEY, '{}');
    expect(loadOperations(storage).applications).toHaveLength(5);
    expect(saveOperations(null, data)).toBe(false);
    expect(loadOperations({ getItem: () => { throw new Error('blocked'); } }).applications).toHaveLength(5);
    expect(saveOperations({ setItem: () => { throw new Error('blocked'); } }, data)).toBe(false);
  });
});
