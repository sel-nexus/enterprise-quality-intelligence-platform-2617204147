import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { readViews, useSavedViews } from './bookmarks';

const key = 'eqip.savedViews.v1';
const view = (name, path = '/demand/pipeline?search=claims') => ({ name, path, segment: 'Insurance' });
afterEach(() => { cleanup(); vi.restoreAllMocks(); localStorage.clear(); });

it('reports malformed JSON and blocked reads as unavailable without throwing', () => {
  localStorage.setItem(key, '{broken');
  expect(readViews('Executive Leadership')).toEqual({ available: false, items: [] });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('blocked', 'SecurityError'); });
  expect(readViews('Executive Leadership')).toEqual({ available: false, items: [] });
});

it('ignores malformed records and unsafe destinations while retaining valid demand URLs', () => {
  const valid = view('Claims');
  localStorage.setItem(key, JSON.stringify({ 'Executive Leadership': [valid, null, {}, view('External', 'https://example.com/demand'), view('Protocol relative', '//example.com/demand'), view('Other route', '/profile'), view('Fragment', '/demand#other'), view('Traversal', '/demand/../profile'), view('Encoded traversal', '/demand/%2e%2e/profile'), view('Backslash', '/demand/\\example.com'), view('Too deep', '/demand/a/b/c'), { name: 'Missing segment', path: '/demand' }] }));
  expect(readViews('Executive Leadership')).toEqual({ available: true, items: [valid] });
});

it('limits reads to 20 valid records and isolates personas, including inherited keys', () => {
  const records = Array.from({ length: 22 }, (_, index) => view(`View ${index}`));
  localStorage.setItem(key, JSON.stringify({ 'Executive Leadership': records, Auditor: [view('Audit')] }));
  expect(readViews('Executive Leadership').items).toEqual(records.slice(0, 20));
  expect(readViews('Auditor').items).toEqual([view('Audit')]);
  expect(readViews('toString').items).toEqual([]);
});

it('preserves existing views and reports failure when storage rejects a write', () => {
  const original = view('Original');
  localStorage.setItem(key, JSON.stringify({ Auditor: [original] }));
  const { result } = renderHook(() => useSavedViews('Auditor'));
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('quota', 'QuotaExceededError'); });
  let saved;
  act(() => { saved = result.current.save([original, view('New')]); });
  expect(saved).toBe(false);
  expect(result.current).toMatchObject({ available: false, items: [original] });
  expect(JSON.parse(localStorage.getItem(key)).Auditor).toEqual([original]);
});

it('reloads views when persona changes and preserves both personas on save', () => {
  localStorage.setItem(key, JSON.stringify({ Auditor: [view('Audit')], 'Executive Leadership': [view('Executive')] }));
  const { result, rerender } = renderHook(({ persona }) => useSavedViews(persona), { initialProps: { persona: 'Auditor' } });
  expect(result.current.items).toEqual([view('Audit')]);
  rerender({ persona: 'Executive Leadership' });
  expect(result.current.items).toEqual([view('Executive')]);
  act(() => { expect(result.current.save([...result.current.items, view('Another')])).toBe(true); });
  expect(JSON.parse(localStorage.getItem(key))).toEqual({ Auditor: [view('Audit')], 'Executive Leadership': [view('Executive'), view('Another')] });
  rerender({ persona: 'Auditor' });
  expect(result.current.items).toEqual([view('Audit')]);
});
