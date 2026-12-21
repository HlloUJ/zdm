<template>
  <div class="admin-layout">
    <AdminTopNav ref="topNav" :inert="!!cashierSession" />
    <div class="admin-shell" :inert="!!cashierSession">
      <AdminSideMenu />
      <main class="page sales-order-page">
        <t-loading :loading="reading.indicator.value">
          <t-alert v-if="scopeError" theme="error" :message="scopeError">
            <template #operation><t-link theme="primary" @click="retryScope">重试</t-link></template>
          </t-alert>
          <SalesOrderList
            v-if="scopeVerified"
            v-model:filter-values="filterDraft"
            :tabs="tabs"
            :active-tab="activeStatus"
            :filters="filters"
            :rows="rows"
            :can="canOrderAction"
            :detail-id="detailId"
            @detail="openDetail"
            @edit="openCashier"
            @back="detailId = undefined"
            :loading="reading.pending.value"
            :error="loadError"
            :expanded-order-ids="expanded"
            :pagination="{ current: page, pageSize, total: result?.total ?? 0, showPageSize: true }"
            @expand-change="updateExpansion"
            @tab-change="switchStatus"
            @search="search"
            @reset="reset"
            @page-change="changePage"
            @receipt="openReceipt"
            @retry="load"
          />
        </t-loading>
      </main>
    </div>
    <CashierDock
      v-if="scopeVerified && canCreateOrder"
      ref="cashierDock"
      :inert="!!cashierSession"
      :get-top-boundary="getTopNavBottom"
      @open="openCashier()"
    />
    <Transition name="ds-editor" @after-leave="finishCashierClose">
      <div
        v-if="cashierSession"
        v-show="!cashierClosing"
        ref="cashierLayer"
        class="sales-cashier-layer"
        :inert="cashierClosing"
      >
        <Cashier
          :key="cashierSession.id"
          :context="cashierSession.context"
          :edit="cashierSession.edit"
          @order-updated="load"
          :attach="() => cashierLayer!"
          :closing="cashierClosing"
          @exit="cashierClosing = true"
          @order-created="load"
        />
      </div>
    </Transition>
    <ReceiptDialog v-if="receipt" :session="receipt" @close="receipt=undefined" @saved="load" />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import type { PageInfo } from 'tdesign-vue-next';
import ReceiptDialog from './receipt/ReceiptDialog.vue';
import { loadReceipt, type ReceiptSession } from './receipt/api';
import AdminTopNav from '@/components/AdminTopNav.vue';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import { adminFeedback, type FilterValues, type ListFilter } from '@/components/foundation';
import { useContentRequest } from '@/composables/useContentRequest';
import { getLoginUser } from '@/services/auth';
import { hasPermission } from '@/services/adminPermissions';
import { ApiError } from '@/services/http';
import {
  isCurrentStoreScopeVerified,
  requireCurrentStoreScope,
  startCurrentStoreScopeMonitor,
} from '@/services/storeScopeValidity';
import { listStoreSalesOrders, type SalesOrderPage } from '@/services/storeSalesOrders';
import { statuses, type Status } from '../status';
import SalesOrderList from '../prototype/SalesOrderList.vue';
import { prefix, type SalesAction } from '../prototype/resources';
import CashierDock from './CashierDock.vue';
import { loadSalesOrder, type EditOrder } from './cashier/api';
import Cashier from './cashier/Cashier.vue';

const warningOptions = [
  { value: 'restock', label: '缺货待补' },
  { value: 'late', label: '延期' },
  { value: 'refund', label: '待退款' },
  { value: 'shipment', label: '发货异常' },
  { value: 'payment', label: '收款异常' },
];
const topNav = ref<InstanceType<typeof AdminTopNav> | null>(null);

function getTopNavBottom() {
  return topNav.value?.$el.getBoundingClientRect().bottom ?? 0;
}

const reading = useContentRequest();
const user = computed(getLoginUser);
const scope = computed(() => [user.value.tenantId, user.value.storeId, user.value.identityId, user.value.id].join(':'));
const scopeVerified = computed(isCurrentStoreScopeVerified);
const canCreateOrder = computed(() => hasPermission(user.value, 'store.order-management.sales.pending.create'));
const cashierDock = ref<InstanceType<typeof CashierDock>>();
const cashierLayer = ref<HTMLElement>();
const cashierSession = shallowRef<{ id: number; context: string; edit?: EditOrder }>();
const cashierClosing = ref(false);
let cashierSessionId = 0;
const scopeError = ref('');
const loadError = ref('');
const result = shallowRef<SalesOrderPage>();
const requestedStatus = ref<Status>();
const activeStatus = computed(() => requestedStatus.value ?? result.value?.status ?? '');
const filterDraft = ref<FilterValues>({});
const applied = shallowRef<FilterValues>({});
const page = ref(1);
const pageSize = ref(10);
const expanded = ref<Array<string | number>>([]);
const detailId = ref<string>();
const canOrderAction = (status: Status, action: SalesAction) =>
  hasPermission(user.value, `${prefix}.sales.${status}.${action}`);
let controller: AbortController | undefined;
let stopScopeMonitor: (() => void) | undefined;

let opening: AbortController | undefined;
async function openCashier(orderId?: string) {
  const allowed = () => orderId === undefined ? canCreateOrder.value
    : canOrderAction('pending', 'edit') && rows.value.some(row => row.id === orderId && row.status === 'pending');
  if (cashierSession.value || opening || !allowed()) return;
  const current = scope.value;
  const request = new AbortController();
  opening = request;
  const valid = () => !request.signal.aborted && current === scope.value && scopeVerified.value && allowed();
  try {
    await requireCurrentStoreScope();
    if (!valid()) return;
    const { tenantId, storeId, id } = user.value;
    const context = [tenantId, storeId, id].join(':');
    const edit = orderId === undefined ? undefined : await loadSalesOrder(context, orderId, request.signal);
    if (!valid()) return;
    cashierClosing.value = false;
    cashierSession.value = { id: ++cashierSessionId, context, edit };
  } catch (error) {
    if (current !== scope.value || request.signal.aborted) return;
    if (orderId && scopeVerified.value) adminFeedback.actionError({ action: '加载', target: '订单', error });
    else onScopeError(error);
  } finally {
    if (opening === request) opening = undefined;
  }
}

async function finishCashierClose() {
  if (!cashierClosing.value) return;
  cashierSession.value = undefined;
  cashierClosing.value = false;
  await nextTick();
  cashierDock.value?.focus();
}

const tabs = computed(() =>
  (result.value?.statuses ?? []).map(({ status, count }) => ({
    value: status,
    label: `${statuses.find((entry) => entry.value === status)?.label}（${count}）`,
  })),
);
const filters = computed<ListFilter[]>(() => [
  { key: 'keyword', label: '订单', searchScope: '订单号/客户姓名/联系电话' },
  {
    key: 'owner',
    label: '负责人',
    kind: 'select',
    options: (result.value?.owners ?? []).map(({ id, name }) => ({ value: id, label: name })),
  },
  {
    key: 'payment',
    label: '收款状态',
    kind: 'select',
    options: [
      { value: 'unpaid', label: '未收款' },
      { value: 'partial', label: '部分收款' },
      { value: 'paid', label: '已收齐' },
    ],
  },
  {
    key: 'warning',
    label: '异常',
    kind: 'select',
    options: warningOptions,
  },
  ...(activeStatus.value === 'shipped'
    ? [{
        key: 'shipment',
        label: '发货进度',
        kind: 'select' as const,
        options: [
          { value: 'partial', label: '部分发货' },
          { value: 'full', label: '全部发货' },
        ],
      }]
    : []),
]);
const rows = computed(() => reading.pending.value || loadError.value ? [] : result.value?.items ?? []);

const receipt = shallowRef<ReceiptSession>();
async function openReceipt(id: string) {
  const source = rows.value.find(row => row.id === id);
  if (!source || source.status === 'cancelled' || receipt.value || opening || cashierSession.value ||
      !canOrderAction(source.status, 'receipt')) return;
  const current = scope.value;
  const request = new AbortController();
  opening = request;
  const valid = () => !request.signal.aborted && current === scope.value && scopeVerified.value &&
    rows.value.includes(source) && canOrderAction(source.status, 'receipt');
  try {
    await requireCurrentStoreScope();
    if (!valid()) return;
    const context = [user.value.tenantId, user.value.storeId, user.value.id].join(':');
    const session = await loadReceipt(id, context, request.signal);
    if (!valid()) return;
    if (session.order.status !== source.status || session.order.number !== source.number) {
      adminFeedback.warning('订单已变化，请重新选择订单');
      void load();
      return;
    }
    if (!session.names.length) {
      adminFeedback.warning('暂无可用款项名称，请先配置');
      return;
    }
    receipt.value = session;
  } catch (error) {
    if (!request.signal.aborted && current === scope.value) adminFeedback.actionError({ action: '加载', target: '收款信息', error });
  } finally {
    if (opening === request) opening = undefined;
  }
}

function clearResult() {
  detailId.value = undefined;
  receipt.value = undefined;
  controller?.abort();
  reading.cancel();
  result.value = undefined;
  expanded.value = [];
  loadError.value = '';
}

async function load() {
  detailId.value = undefined;
  if (!scopeVerified.value) return;
  controller?.abort();
  controller = new AbortController();
  const signal = controller.signal;
  const request = reading.start();
  const requestScope = scope.value;
  loadError.value = '';
  const field = (name: string) => String(applied.value[name] ?? '').trim() || undefined;
  try {
    const data = await listStoreSalesOrders({
      status: requestedStatus.value,
      page: page.value,
      pageSize: pageSize.value,
      keyword: field('keyword'),
      owner: field('owner'),
      payment: field('payment'),
      shipment: field('shipment'),
      warning: field('warning'),
      start: field('start'),
      end: field('end'),
    }, signal);
    if (!request.current() || requestScope !== scope.value || !scopeVerified.value) return;

    result.value = data;
    const lastPage = Math.max(1, Math.ceil(data.total / pageSize.value));
    if (page.value > lastPage) {
      page.value = lastPage;
      await load();
      return;
    }
  } catch (error) {
    if (!request.current() || signal.aborted || requestScope !== scope.value) return;
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      result.value = undefined;
      requestedStatus.value = undefined;
      filterDraft.value = {};
      applied.value = {};
      page.value = 1;
      expanded.value = [];
    }
    loadError.value = error instanceof Error ? error.message : '销售订单加载失败';
  } finally {
    request.finish();
  }
}

async function runScopedRead(read: () => void) {
  const previous = result.value;
  const currentScope = scope.value;
  try {
    await requireCurrentStoreScope();
    if (previous === result.value && currentScope === scope.value && scopeVerified.value) {
      read();
    }
  } catch (error) {
    if (previous === result.value && currentScope === scope.value) onScopeError(error);
  }
}

function updateExpansion(id: string) {
  return runScopedRead(() => {
    expanded.value = expanded.value.includes(id)
      ? expanded.value.filter((entry) => entry !== id)
      : [...expanded.value, id];
  });
}

function openDetail(id: string) {
  return runScopedRead(() => {
    const order = rows.value.find((row) => row.id === id);
    if (order && canOrderAction(order.status, 'detail')) detailId.value = order.id;
  });
}

function search() {
  applied.value = { ...filterDraft.value };
  page.value = 1;
  expanded.value = [];
  void load();
}

function reset() {
  filterDraft.value = {};
  search();
}

function switchStatus(value: string | number) {
  const status = result.value?.statuses.find((entry) => entry.status === value)?.status;
  if (!status || status === activeStatus.value) return;
  requestedStatus.value = status;
  reset();
}

function changePage(info: PageInfo) {
  if (page.value === info.current && pageSize.value === info.pageSize) return;
  page.value = info.pageSize === pageSize.value ? info.current : 1;
  pageSize.value = info.pageSize;
  expanded.value = [];
  void load();
}

function onScopeError(error: unknown) {
  clearResult();
  scopeError.value = error instanceof Error ? error.message : '门店身份核验失败';
}

async function retryScope() {
  try {
    await requireCurrentStoreScope();
  } catch (error) {
    onScopeError(error);
  }
}

watch(scope, () => {
  opening?.abort();
  cashierSession.value = undefined;
  cashierClosing.value = false;
  clearResult();
  scopeError.value = '';
  requestedStatus.value = undefined;
  filterDraft.value = {};
  applied.value = {};
  page.value = 1;
}, { flush: 'sync' });
watch(scopeVerified, (verified) => {
  if (verified) {
    scopeError.value = '';
    void load();
  } else {
    opening?.abort();
    cashierSession.value = undefined;
    cashierClosing.value = false;
    clearResult();
  }
}, { immediate: true, flush: 'sync' });

onMounted(() => { stopScopeMonitor = startCurrentStoreScopeMonitor(onScopeError); });
onBeforeUnmount(() => {
  opening?.abort();
  stopScopeMonitor?.();
  controller?.abort();
});
</script>
