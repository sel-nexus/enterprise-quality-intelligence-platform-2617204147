/** Exercise local preference validation, persistence and sample permissions. */
import { beforeEach, describe, expect, it } from 'vitest';
import { canSaveAction, defaults, loadWorkspace, normalizeWorkspace, saveWorkspace, STORAGE_KEY, toggleSavedAction } from './store';

beforeEach(() => localStorage.clear());

describe('workspace persistence', () => {
  it('persists persona, segment, navigation preference and saved actions', () => {
    const state = { ...defaults, persona: 'Quality Engineer', segment: 'Growth', collapsed: true, saved: ['release'], notificationsRead: true };
    expect(saveWorkspace(localStorage, state)).toBe(true);
    expect(loadWorkspace(localStorage)).toEqual(state);
  });
  it('recovers malformed and invalid stored values without accepting unknown actions', () => {
    localStorage.setItem(STORAGE_KEY, '{bad');
    expect(loadWorkspace(localStorage)).toEqual(defaults);
    expect(normalizeWorkspace({ persona: 'Unknown', segment: 'Mars', collapsed: 'yes', saved: ['release', 'release', 'unknown'] })).toEqual({ ...defaults, saved: ['release'] });
  });
  it('handles unavailable storage', () => {
    const unavailable = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
    expect(loadWorkspace(unavailable)).toEqual(defaults);
    expect(saveWorkspace(unavailable, defaults)).toBe(false);
    expect(saveWorkspace(null, defaults)).toBe(false);
  });
});

describe('simulated action permissions', () => {
  it('allows an engineer to save and remove a known recommendation', () => {
    const initial = { ...defaults, persona: 'Quality Engineer' };
    const saved = toggleSavedAction(initial, 'release');
    expect(saved.saved).toEqual(['release']);
    expect(toggleSavedAction(saved, 'release').saved).toEqual([]);
  });
  it('rejects view-only, unknown personas and unknown recommendations', () => {
    expect(canSaveAction('Read Only User')).toBe(false);
    expect(canSaveAction('unknown')).toBe(false);
    expect(toggleSavedAction({ ...defaults, persona: 'Read Only User' }, 'release').saved).toEqual([]);
    expect(toggleSavedAction(defaults, 'unknown').saved).toEqual([]);
  });
});

describe('overview fixture selection', () => {
  it('combines filters against the same linked example and supports date ranges', async () => {
    const { filterSegmentExamples } = await import('./store');
    expect(filterSegmentExamples({ risk: 'High', environment: 'Production', days: '7' }).map((item) => item.segment)).toEqual(['Insurance']);
    expect(filterSegmentExamples({ risk: 'High', environment: 'QA' })).toEqual([]);
    expect(filterSegmentExamples({ segment: 'Growth', application: 'Member Enrollment' })[0].release).toBe('Enrollment 5.1');
    expect(filterSegmentExamples({ days: '1' })).toEqual([]);
  });
  it('maps each known persona to an implemented overview and safely defaults unknown personas', async () => {
    const { personaLanding } = await import('./store');
    const { personas, personaViews } = await import('./fixtures');
    for (const persona of personas) expect(personaLanding(persona.id)).toBe(`/overview/${personaViews[persona.access].path}`);
    expect(personaLanding('unknown')).toBe('/overview/enterprise');
    expect(personaLanding('Quality Engineer')).not.toBe(personaLanding('Executive Leadership'));
  });
});
