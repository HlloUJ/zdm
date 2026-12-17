import { computed, ref, watch, type Ref } from 'vue';
import { getLoginUser } from '@/services/auth';
import { ApiError, getAuthToken } from '@/services/http';
import {
  getStorePurgeResult,
  listStorePurgeFollowUps,
  markStorePurgeSeen,
  type StoreExitNotice,
  type StoreExitResult,
} from '@/services/stores';

const pollDelay = 5000;
const revisitDelay = 15000;
const retryDelay = 15000;

// A slow response must never overlap the next request or outlive its dialog/identity.
function poll(
  delay: number,
  read: (signal: AbortSignal) => Promise<boolean>,
  onError: (denied: boolean) => void,
  immediate = false,
) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  let controller: AbortController;
  const run = async () => {
    controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      if (await read(controller.signal) && !stopped) timer = setTimeout(run, delay);
    } catch (error) {
      if (stopped) return;
      const denied = error instanceof ApiError && [401, 403].includes(error.status);
      onError(denied);
      if (!denied) timer = setTimeout(run, retryDelay);
    } finally {
      clearTimeout(timeout);
    }
  };
  if (immediate) void run();
  else timer = setTimeout(run, delay);
  return () => {
    stopped = true;
    clearTimeout(timer);
    controller?.abort();
  };
}

export function useStoreDeleteResults(canDelete: Ref<boolean>, busy: () => boolean) {
  const deleteResult = ref<StoreExitNotice>();
  const visible = ref(false);
  const submittingStore = ref<string>();
  const processing = computed(() => deleteResult.value?.cleanupStatus === 'PENDING');
  const progressVisible = computed({
    get: () => submittingStore.value !== undefined || (visible.value && processing.value),
    set(open: boolean) {
      if (open) return;
      // Closing progress never acknowledges a warning or cancels a submitted deletion.
      submittingStore.value = undefined;
      if (processing.value) {
        visible.value = false;
        deleteResult.value = undefined;
      }
    },
  });
  const closing = ref(false);
  const refreshFailed = ref(false);
  const queued = ref<StoreExitNotice[]>([]);
  const handled = new Set<string>();
  let session: string | null = null;

  function showDeleteResult(storeName: string, result: StoreExitResult) {
    handled.add(result.operationId);
    deleteResult.value = { storeName, operationId: result.operationId, storeId: result.storeId, cleanupStatus: result.cleanupStatus };
    visible.value = true;
  }

  const deleteResultVisible = computed({
    get: () => visible.value && !processing.value,
    set(open: boolean) {
      if (open || !visible.value || processing.value) return;
      closing.value = true;
      visible.value = false;
      const notice = deleteResult.value;
      if (notice?.cleanupStatus === 'ATTENTION' && canDelete.value && session === getAuthToken()) {
        // If delivery fails the server keeps it unread for the next visit.
        void markStorePurgeSeen(notice).catch(() => {});
      }
    },
  });

  function resultClosed() {
    closing.value = false;
    if (!visible.value) deleteResult.value = undefined;
  }

  watch([getLoginUser, canDelete], ([, allowed], _, onCleanup) => {
    session = getAuthToken();
    submittingStore.value = undefined;
    visible.value = false;
    closing.value = false;
    deleteResult.value = undefined;
    queued.value = [];
    handled.clear();
    if (!allowed || !session) return;

    // Only operations outstanding on entry are considered here. A newly closed
    // pending dialog must not immediately reopen while the operator is working.
    let prior: Set<string> | undefined;
    onCleanup(poll(revisitDelay, async (signal) => {
      if (session !== getAuthToken()) return false;
      const rows = await listStorePurgeFollowUps(signal);
      if (signal.aborted || session !== getAuthToken()) return false;
      const entered = prior ??= new Set(rows.map(row => row.operationId));
      const outstanding = rows.filter(row => entered.has(row.operationId) && !handled.has(row.operationId));
      queued.value = outstanding.filter(row => row.cleanupStatus === 'ATTENTION');
      return outstanding.some(row => row.cleanupStatus === 'PENDING');
    }, denied => { if (denied) queued.value = []; }, true));
  }, { immediate: true, flush: 'sync' });

  watch([queued, visible, submittingStore, closing, busy], () => {
    if (!canDelete.value || busy() || submittingStore.value !== undefined || visible.value || closing.value || session !== getAuthToken()) return;
    const next = queued.value.find(row => !handled.has(row.operationId));
    if (!next) return;
    handled.add(next.operationId);
    deleteResult.value = next;
    visible.value = true;
  });

  watch([visible, deleteResult], ([open, notice], _, onCleanup) => {
    refreshFailed.value = false;
    if (!open || notice?.cleanupStatus !== 'PENDING') return;
    onCleanup(poll(pollDelay, async (signal) => {
      if (session !== getAuthToken()) return false;
      const updated = await getStorePurgeResult(notice.storeId, signal);
      if (signal.aborted || session !== getAuthToken() || !visible.value || deleteResult.value !== notice) return false;
      if (updated.operationId !== notice.operationId || updated.storeId !== notice.storeId ||
          updated.databaseStatus !== 'CLEARED' || !['PENDING', 'COMPLETE', 'ATTENTION'].includes(updated.cleanupStatus)) {
        throw new Error('删除结果与当前门店不符');
      }
      refreshFailed.value = false;
      notice.cleanupStatus = updated.cleanupStatus;
      return updated.cleanupStatus === 'PENDING';
    }, denied => {
      if (denied) visible.value = false;
      else refreshFailed.value = true;
    }));
  }, { flush: 'sync' });

  return { deleteResult, deleteResultVisible, showDeleteResult, resultClosed, refreshFailed,
    submittingStore, progressVisible };
}
