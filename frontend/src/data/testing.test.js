/** Verify the testing client uses HTTP rather than local domain data. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addSchedule, changeSchedule, filterApplications, loadOperations } from './testing';
import { saveAsset, assetAction, saveSchedule } from './api';

afterEach(() => vi.unstubAllGlobals());

describe('testing API client', () => {
  it('loads linked collections over HTTP and marks truncated pages', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => ({ ok: true, status: 200, json: async () => ({ items: [{ id: url.includes('applications') ? 'APP-101' : 'record' }], total: url.includes('test-assets') ? 101 : 1 }) })));
    const result = await loadOperations();
    expect(result.applications[0].id).toBe('APP-101');
    expect(result.tests[0].id).toBe('record');
    expect(result.truncated).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it('propagates network and HTTP errors instead of substituting fixtures', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(loadOperations()).rejects.toThrow('service unavailable');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ detail: 'Duplicate asset' }) })));
    await expect(saveAsset({ name: 'duplicate' })).rejects.toThrow('Duplicate asset');
  });

  it('sends writes and handles no-content deletes', async () => {
    const fetcher = vi.fn(async (url, options) => ({ ok: true, status: options.method === 'DELETE' ? 204 : 200, json: async () => ({ id: '1', url }) }));
    vi.stubGlobal('fetch', fetcher);
    await addSchedule({ name: 'Nightly' });
    await saveSchedule({ name: 'Changed' }, 'S 1');
    await changeSchedule('S 1', 'pause');
    await expect(changeSchedule('S 1', 'delete')).resolves.toBeNull();
    await saveAsset({ name: 'Asset' }, 'T1');
    await assetAction('T1', 'approve');
    expect(fetcher.mock.calls.map(([url, options]) => [url, options.method])).toEqual([
      ['/api/v1/testing/schedules', 'POST'], ['/api/v1/testing/schedules/S%201', 'PUT'],
      ['/api/v1/testing/schedules/S%201/pause', 'POST'], ['/api/v1/testing/schedules/S%201', 'DELETE'],
      ['/api/v1/testing/test-assets/T1', 'PUT'], ['/api/v1/testing/test-assets/T1/approve', 'POST'],
    ]);
  });

  it('preserves application inventory filters', () => {
    const applications = [{ id: 'APP-1', name: 'Claims', owner: 'Maya', technology: 'Java', segment: 'Insurance', capability: 'Claims', lifecycle: 'Production', criticality: 'High', score: 60 }];
    expect(filterApplications(applications, { search: 'maya', quality: 'Below 70' })).toHaveLength(1);
    expect(filterApplications(applications, { search: 'other' })).toHaveLength(0);
  });
});
