import { effectScope, nextTick, ref } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getStorePurgeResult, listStorePurgeFollowUps, markStorePurgeSeen } from '@/services/stores';
import { useStoreDeleteResults } from './useStoreDeleteResults';
import { ApiError } from '@/services/http';

vi.mock('@/services/stores', () => ({
  listStorePurgeFollowUps: vi.fn(),
  markStorePurgeSeen: vi.fn(),
  getStorePurgeResult: vi.fn(),
}));

const first = { operationId: 'a', storeId: 1, storeName: '甲店', cleanupStatus: 'PENDING' } as const;
const second = { operationId: 'b', storeId: 2, storeName: '乙店', cleanupStatus: 'ATTENTION' } as const;
const base = { ...first, databaseStatus: 'CLEARED', retained: [], pendingTasks: 1 } as const;
let scope: ReturnType<typeof effectScope>;
const permission = ref(true);
const busy = ref(false);

function start() {
  return scope.run(() => useStoreDeleteResults(permission, () => busy.value))!;
}

beforeEach(() => {
  scope = effectScope();
  vi.useFakeTimers();
  vi.resetAllMocks();
  localStorage.setItem('zdm-admin-token', 'original');
  permission.value = true;
  busy.value = false;
  vi.mocked(listStorePurgeFollowUps).mockResolvedValue([]);
  vi.mocked(markStorePurgeSeen).mockResolvedValue(true);
});

afterEach(() => {
  scope.stop();
  vi.useRealTimers();
  localStorage.removeItem('zdm-admin-token');
});

it('recovers after network errors, ignores mismatched results and stops at completion', async () => {
  const results = start();
  vi.mocked(getStorePurgeResult)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({ ...base, retained: [], operationId: 'wrong', cleanupStatus: 'ATTENTION' })
    .mockResolvedValueOnce({ ...base, retained: [], cleanupStatus: 'COMPLETE', pendingTasks: 0 });
  results.showDeleteResult('甲店', { ...base, retained: [] });
  await vi.advanceTimersByTimeAsync(5000);
  expect(results.refreshFailed.value).toBe(true);
  expect(results.deleteResultVisible.value).toBe(false);
  expect(results.progressVisible.value).toBe(true);
  await vi.advanceTimersByTimeAsync(15000);
  expect(results.deleteResult.value?.cleanupStatus).toBe('PENDING');
  await vi.advanceTimersByTimeAsync(15000);
  expect(results.deleteResult.value?.cleanupStatus).toBe('COMPLETE');
  expect(results.deleteResultVisible.value).toBe(true);
  expect(results.progressVisible.value).toBe(false);
  expect(results.refreshFailed.value).toBe(false);
  await vi.advanceTimersByTimeAsync(30000);
  expect(getStorePurgeResult).toHaveBeenCalledTimes(3);
  results.deleteResultVisible.value = false;
  expect(markStorePurgeSeen).not.toHaveBeenCalled();
});

it('does not overlap requests or replace the next result when the old response arrives', async () => {
  let finish!: () => void;
  vi.mocked(getStorePurgeResult).mockImplementation(() => new Promise(resolve => {
    finish = () => resolve({ ...base, retained: [], cleanupStatus: 'ATTENTION' });
  }));
  const results = start();
  results.showDeleteResult('甲店', { ...base, retained: [] });
  await vi.advanceTimersByTimeAsync(11000);
  expect(getStorePurgeResult).toHaveBeenCalledTimes(1);
  expect(results.deleteResultVisible.value).toBe(false);
  expect(results.progressVisible.value).toBe(true);
  results.progressVisible.value = false;
  expect(vi.mocked(getStorePurgeResult).mock.calls[0][1]?.aborted).toBe(true);
  results.resultClosed();
  results.showDeleteResult('乙店', { ...base, ...second, retained: [], cleanupStatus: 'COMPLETE' });
  finish();
  await vi.advanceTimersByTimeAsync(20000);
  expect(results.deleteResult.value).toEqual({ ...second, cleanupStatus: 'COMPLETE' });
  expect(markStorePurgeSeen).not.toHaveBeenCalled();
});

it('finishes checking a pending earlier deletion after returning and waits for other dialogs', async () => {
  busy.value = true;
  vi.mocked(listStorePurgeFollowUps).mockResolvedValueOnce([first])
    .mockResolvedValueOnce([{ ...first, cleanupStatus: 'ATTENTION' }, second]);
  const results = start();
  await vi.advanceTimersByTimeAsync(15000);
  expect(results.deleteResultVisible.value).toBe(false);
  busy.value = false;
  await nextTick();
  expect(results.deleteResult.value?.storeName).toBe('甲店');
  expect(results.deleteResult.value?.cleanupStatus).toBe('ATTENTION');
  expect(markStorePurgeSeen).not.toHaveBeenCalled();
  results.deleteResultVisible.value = false;
  results.resultClosed();
  await nextTick();
  expect(markStorePurgeSeen).toHaveBeenCalledOnce();
  expect(results.deleteResultVisible.value).toBe(false);
});

it('does not check without permission and drops responses on revocation or disposal', async () => {
  permission.value = false;
  const results = start();
  expect(listStorePurgeFollowUps).not.toHaveBeenCalled();
  vi.mocked(listStorePurgeFollowUps).mockResolvedValue([second]);
  permission.value = true;
  permission.value = false;
  await vi.advanceTimersByTimeAsync(0);
  expect(results.deleteResultVisible.value).toBe(false);
  permission.value = true;
  scope.stop();
  await vi.advanceTimersByTimeAsync(20000);
  expect(results.deleteResultVisible.value).toBe(false);
  expect(markStorePurgeSeen).not.toHaveBeenCalled();
});

it('stops on lost permissions and never acknowledges a failed progress check', async () => {
  vi.mocked(getStorePurgeResult).mockRejectedValue(new ApiError('denied', 403));
  const results = start();
  results.showDeleteResult('甲店', { ...base, retained: [] });
  await vi.advanceTimersByTimeAsync(30000);
  expect(results.deleteResultVisible.value).toBe(false);
  expect(getStorePurgeResult).toHaveBeenCalledOnce();
  expect(markStorePurgeSeen).not.toHaveBeenCalled();
});

it('shows a late warning in the open dialog and records it only after dismissal', async () => {
  const results = start();
  vi.mocked(getStorePurgeResult).mockResolvedValue({ ...base, retained: [], cleanupStatus: 'ATTENTION' });
  results.showDeleteResult('甲店', { ...base, retained: [] });
  await vi.advanceTimersByTimeAsync(5000);
  expect(results.deleteResultVisible.value).toBe(true);
  expect(results.progressVisible.value).toBe(false);
  expect(results.deleteResult.value).toEqual({ ...first, cleanupStatus: 'ATTENTION' });
  await vi.advanceTimersByTimeAsync(15000);
  expect(getStorePurgeResult).toHaveBeenCalledOnce();
  expect(markStorePurgeSeen).not.toHaveBeenCalled();
  results.deleteResultVisible.value = false;
  expect(markStorePurgeSeen).toHaveBeenCalledExactlyOnceWith({ ...first, cleanupStatus: 'ATTENTION' });
});
