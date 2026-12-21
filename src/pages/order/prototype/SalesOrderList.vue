<template>
  <AdminDetailPage v-if="detail" :title="detail.number" :items="detailItems">
    <t-button :theme="buttonTheme('back')" variant="outline" @click="emit('back')">返回列表</t-button>
    <h3 class="form-section-title">商品明细</h3>
    <SalesOrderGoods :lines="detail.lines" />
  </AdminDetailPage>
  <div v-else class="sales-order-list">
    <div class="sales-order-filter-card">
      <AdminListPage
        :tabs="tabs"
        :active-tab="activeTab"
        :filters="designFilters"
        :filter-values="filterValues"
        :table-props="{ data: [], columns: [], rowKey: 'id', showHeader: false }"
        @update:filter-values="emit('update:filterValues', $event)"
        @tab-change="emit('tabChange', $event)"
        @search="emit('search')"
        @reset="emit('reset')"
      >
        <template #filter-createdRange
          ><t-date-range-picker
            :value="dateRange"
            data-design-control="order-filter-dates"
            :placeholder="['开始日期', '结束日期']"
            clearable
            @change="changeDates"
        /></template>
      </AdminListPage>
    </div>
    <AdminListPage
      :table-props="{
        rowKey: 'id',
        data: orderRows,
        columns: [{ colKey: 'order', title: '' }],
        showHeader: false,
        tableLayout: 'fixed',
        rowClassName: 'order-card-row',
        empty: error || loading ? ' ' : undefined,
      }"
      @page-change="emit('pageChange', $event)"
    >
      <template v-if="error" #topContent>
        <t-alert theme="error" :message="error">
          <template #operation><t-link theme="primary" @click="emit('retry')">重试</t-link></template>
        </t-alert>
      </template>
      <template v-if="!error && !loading" #empty>
        <t-empty size="large" title="暂无订单" />
      </template>
      <template #order="{ row: order }">
        <article class="order-card" :data-order-id="order.id">
          <header class="order-card__header">
            <div class="order-card__identity">
              <strong>
                <span>{{ order.number }}</span><CopyIconButton
                  :aria-label="`复制订单号 ${order.number}`"
                  title="复制订单号"
                  @click="copyNumber(order.number)"
                />
              </strong>
              <t-tag theme="primary" variant="light">{{
                statuses.find((s) => s.value === order.status)?.label
              }}</t-tag>
            </div>
            <div v-if="order.showDetail || order.showPlan || order.actions.length" class="order-card__actions">
              <t-button
                v-if="order.showDetail"
                :theme="buttonTheme('view')"
                variant="outline"
                @click="emit('detail', order.id)"
              >详情</t-button>
              <t-button v-if="order.showPlan" :theme="buttonTheme('view')">安排发货</t-button>
              <t-dropdown
                v-if="order.actions.length"
                :options="order.actions"
                @click="onMenuAction($event, order)"
                :min-column-width="240"
                :max-column-width="360"
                placement="bottom-right"
                trigger="click"
              >
                <t-button :theme="buttonTheme('reset')" variant="outline">
                  操作<template #suffix><t-icon name="chevron-down" /></template>
                </t-button>
              </t-dropdown>
            </div>
          </header>
          <div class="business-intro">
            <div class="order-meta">
              <div>
                <span class="meta-label">客户</span><strong class="customer-name">{{ order.customerName || '—' }}</strong
                ><span class="meta-phone">{{ order.phone }}</span>
              </div>
              <div>
                <span class="meta-label">负责人</span><span>{{ order.ownerName }}</span>
              </div>
              <div class="meta-secondary">
                <span class="meta-label">创建人</span><span>{{ order.creator }}</span>
              </div>
              <div class="meta-secondary">
                <span class="meta-label">创建时间</span><span>{{ dateTime(order.createdAt) }}</span>
              </div>
            </div>
            <t-button
              :theme="buttonTheme('view')"
              class="order-toggle"
              variant="text"
              :aria-expanded="isExpanded(order.id)"
              @click="toggleExpansion(order.id)"
            >
              {{ isExpanded(order.id) ? '收起' : '展开'
              }}<template #suffix><t-icon :name="isExpanded(order.id) ? 'chevron-up' : 'chevron-down'" /></template>
            </t-button>
          </div>
          <div class="metric-band">
            <div class="order-summary__business" :class="{ 'has-custom-items': order.customItems }">
              <div class="order-metric">
                <div class="order-metric__label">成交金额</div>
                <div class="money">
                  <span>¥</span><strong class="order-metric__amount">{{ decimal(order.total) }}</strong>
                </div>
              </div>
              <div class="order-metric">
                <div class="order-metric__label">收款情况</div>
                <div class="order-metric__received">已收 {{ currency(order.received) }}</div>
                <div v-if="order.outstanding" class="order-metric__outstanding">
                  待收 {{ currency(order.outstanding) }}
                </div>
                <div v-else-if="!order.refund" class="order-metric__paid">已收齐</div>
                <div v-if="order.refund" class="order-metric__outstanding">
                  待退款 {{ currency(order.refund) }}
                </div>
              </div>
              <div class="order-metric">
                <div class="order-metric__label">发货进度</div>
                <div class="shipping-value">
                  <span>已发 {{ order.shipped }} / 共 {{ order.quantity }}</span
                  ><span class="order-metric__progress-label">{{ shipmentLabel(order) }}</span>
                </div>
                <t-progress :percentage="orderProgress(order)" :label="false" size="small" />
              </div>
              <div v-if="order.customItems" class="order-metric order-metric--custom">
                <t-tag theme="primary" variant="dark">含定制商品</t-tag>
                <div>{{ order.customItems }} 项（共 {{ order.customQuantity }} 件）</div>
              </div>
              <div class="order-metric">
                <div class="order-metric__label">异常</div>
                <t-space v-if="order.warnings.length" break-line size="small"
                  ><t-tag v-for="warning in order.warnings" :key="warning" theme="danger" variant="light">{{
                    warningLabel(warning)
                  }}</t-tag></t-space
                ><t-tag v-else theme="success" variant="light">无异常</t-tag>
              </div>
            </div>
          </div>
          <section v-if="isExpanded(order.id)" class="order-goods">
            <div
              class="order-goods__heading"
              role="button"
              tabindex="0"
              @click="toggleExpansion(order.id)"
              @keydown.enter="toggleExpansion(order.id)"
            >
              <strong>商品明细</strong><span>{{ order.lines.length }} 项</span>
            </div>
            <SalesOrderGoods :lines="order.lines" />
          </section>
        </article>
      </template>
    </AdminListPage>
    <div v-if="!error && Number(visiblePagination.total) > Number(visiblePagination.pageSize)" class="zdm-admin-pagination">
      <t-pagination v-bind="visiblePagination" @change="emit('pageChange', $event)" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { PageInfo, TableProps } from 'tdesign-vue-next';
import {
  AdminListPage,
  AdminDetailPage,
  adminFeedback,
  type ListFilter,
  type FilterValues,
} from '@/components/foundation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import CopyIconButton from '@/components/CopyIconButton.vue';
import type { SalesOrder, SalesOrderWarning } from '@/services/storeSalesOrders';
import { statuses, type Status } from '../status';
import SalesOrderGoods from '../sales/SalesOrderGoods.vue';
import { salesActions, type SalesAction } from './resources';

const props = defineProps<{
  rows: SalesOrder[];
  detailId?: string;
  can: (status: Status, action: SalesAction) => boolean;
  loading: boolean;
  error: string;
  tabs: { value: string; label: string }[];
  activeTab: string;
  filters: ListFilter[];
  filterValues: FilterValues;
  expandedOrderIds: Array<string | number>;
  pagination: TableProps['pagination'];
}>();
const emit = defineEmits<{
  'update:filterValues': [value: FilterValues];
  tabChange: [value: string | number];
  search: [];
  reset: [];
  retry: [];
  pageChange: [info: PageInfo];
  receipt: [id: string];
  expandChange: [id: string];
  detail: [id: string];
  edit: [id: string];
  back: [];
}>();
function onAction(option: { value?: unknown }, order: SalesOrder) {
  if (option.value === 'edit' && order.status === 'pending' && props.can(order.status, 'edit')) {
    emit('edit', order.id);
  }
}
const actionLabels = new Map(salesActions);
function onMenuAction(option: { value?: unknown }, order: SalesOrder) {
  if (option.value !== 'receipt') return onAction(option, order);
  if (order.status !== 'cancelled' && props.can(order.status, 'receipt')) {
    emit('receipt', order.id);
  }
}
function menuActions(order: SalesOrder, canDispatch: boolean) {
  const ids: SalesAction[] = [];
  if (order.status === 'pending') ids.push('edit', 'confirm');
  ids.push('copy');
  if (order.status !== 'cancelled') ids.push('receipt');
  ids.push('refund');
  if (canDispatch) ids.push('supply');
  if (order.status !== 'completed' && order.status !== 'cancelled') ids.push('cancel', 'terms');
  return ids.filter((id) => props.can(order.status, id))
    .map((value) => ({ value, content: actionLabels.get(value) }));
}
const orderRows = computed(() => props.rows.map((order) => {
  const customized = order.lines.filter((line) => line.customized && line.quantity > line.cancelled);
  const quantity = customized.reduce((sum, line) => sum + line.quantity - line.cancelled, 0);
  const canDispatch = (order.status === 'confirmed' || order.status === 'shipped') && order.pending > 0;
  return {
    ...order,
    customItems: customized.length,
    customQuantity: quantity,
    showDetail: props.can(order.status, 'detail'),
    showPlan: canDispatch && props.can(order.status, 'plan'),
    actions: menuActions(order, canDispatch),
  };
}));
const visiblePagination = computed(() => ({
  ...props.pagination,
  showJumper: false,
  pageSizeOptions: [3, 10, 20],
}));
const designFilters = computed<ListFilter[]>(() => [
  ...props.filters.filter((field) => !['start', 'end', 'shipment'].includes(field.key)),
  { key: 'createdRange', label: '创建时间' },
  ...props.filters.filter((field) => field.key === 'shipment'),
]);
const dateRange = computed(() =>
  props.filterValues.start && props.filterValues.end
    ? [String(props.filterValues.start), String(props.filterValues.end)]
    : [],
);
function changeDates(value: unknown) {
  const dates = Array.isArray(value) ? value : [];
  emit('update:filterValues', { ...props.filterValues, start: dates[0], end: dates[1] });
}
const decimal = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const currency = (value: number) => `¥ ${decimal(value)}`;
const dateTime = (value: string) => value.replace('T', ' ').slice(0, 16);
const isExpanded = (id: string) => props.expandedOrderIds.includes(id);
function toggleExpansion(id: string) {
  emit('expandChange', id);
}
async function copyNumber(id: string) {
  try {
    await navigator.clipboard.writeText(id);
    await adminFeedback.success('订单号已复制');
  } catch {
    await adminFeedback.error('复制失败，请重试');
  }
}
const warningLabels: Record<SalesOrderWarning, string> = {
  restock: '缺货待补', late: '有延期', refund: '待退款', shipment: '发货异常', payment: '收款异常',
};
const warningLabel = (warning: SalesOrderWarning) => warningLabels[warning];
const shipmentLabel = (order: SalesOrder) => order.pending === 0 ? '全部发货' : order.shipped > 0 ? '部分发货' : '未发货';
const detail = computed(() => orderRows.value.find((row) => row.id === props.detailId && row.showDetail));
const detailItems = computed(() => {
  const order = detail.value;
  if (!order) return [];
  return [
    { label: '订单状态', value: statuses.find((s) => s.value === order.status)?.label },
    { label: '客户', value: order.customerName || '—' },
    { label: '联系电话', value: order.phone || '—' },
    { label: '负责人', value: order.ownerName },
    { label: '创建人', value: order.creator },
    { label: '创建时间', value: dateTime(order.createdAt) },
    { label: '成交金额', value: currency(order.total) },
    { label: '已收', value: currency(order.received) },
    order.refund ? { label: '待退款', value: currency(order.refund) } : { label: '待收', value: currency(order.outstanding) },
    { label: '发货进度', value: `已发 ${order.shipped} / 共 ${order.quantity}` },
    { label: '异常', value: order.warnings.map(warningLabel).join('、') || '无异常' },
    ...(order.customItems ? [{ label: '定制商品', value: `${order.customItems} 项（共 ${order.customQuantity} 件）` }] : []),
  ];
});
const orderProgress = (order: SalesOrder) => Math.min(100, Math.round(order.shipped / Math.max(1, order.quantity) * 100));
</script>
<style scoped>
/* Approved source: order-design-v3, scheme 1. */
:global(.admin-layout .page.sales-order-page) {
  background: var(--td-bg-color-page);
}
.sales-order-list {
  min-width: 0;
  font-family: -apple-system, BlinkMacSystemFont, var(--td-font-family);
  color: var(--td-text-color-secondary);
  container-type: inline-size;
  container-name: orders;
  max-width: 1600px;
  margin-inline: auto;
}
.sales-order-list > :deep(.zdm-official-list-page) {
  margin-block-start: var(--td-comp-margin-l);
  padding: 0;
  background: transparent;
}
.sales-order-list > :deep(.zdm-official-list-page > .t-table) {
  background: transparent;
}
.sales-order-list > :deep(.zdm-official-list-page > .t-table > .t-table__content > table) {
  border-collapse: separate;
  border-spacing: 0;
}
.sales-order-list > :deep(.zdm-official-list-page > .t-table .t-table__empty-row:has(> td > .t-table__empty > .t-empty)) {
  background: transparent;
}
.sales-order-list :deep(.order-card-row),
.sales-order-list :deep(.order-card-row:hover) {
  background: transparent;
}
.sales-order-list :deep(.order-card-row > td) {
  padding: var(--td-comp-margin-l) 0 0;
  border: 0;
  background: transparent;
}
.sales-order-list :deep(.order-card-row:first-child > td) {
  padding-block-start: 0;
}
.sales-order-filter-card :deep(.t-table) {
  display: none;
}
.sales-order-filter-card :deep(.zdm-official-list-page__grid-filters) {
  margin-bottom: 0;
}
.order-card__identity strong {
  display: inline-flex;
  align-items: center;
  font: var(--td-font-mark-medium);
  color: var(--order-identity-color);
}
@container orders (max-width: 960px) {
  .order-card__header {
    gap: var(--td-comp-margin-s);
  }
}
.order-card {
  --order-identity-color: #5b75a6;

  min-width: 0;
  font-family: -apple-system, BlinkMacSystemFont, var(--td-font-family);
  color: var(--td-text-color-secondary);
  position: relative;
  background: var(--td-bg-color-container);
  border: 1px solid var(--td-component-stroke);
  border-radius: var(--td-radius-medium);
  overflow: hidden;
}
.order-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--td-comp-margin-l);
  padding: var(--td-comp-paddingTB-s) var(--td-comp-paddingLR-xl);
  border-bottom: 1px solid var(--td-component-stroke);
}
.order-card__identity {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
  flex-wrap: wrap;
}
.order-card__actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--td-comp-margin-s);
  flex-wrap: wrap;
  flex: none;
  margin-inline-start: auto;
}
.business-intro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--td-comp-margin-xl);
  padding: var(--td-comp-paddingTB-l) var(--td-comp-paddingLR-xl);
}
.metric-band {
  padding: var(--td-comp-paddingTB-l) var(--td-comp-paddingLR-xl);
  background: var(--td-bg-color-secondarycontainer);
}
.order-goods {
  padding: var(--td-comp-paddingTB-l) var(--td-comp-paddingLR-xl);
  min-width: 0;
  overflow-x: auto;
}
.order-goods__heading {
  display: flex;
  gap: var(--td-comp-margin-s);
  align-items: center;
  margin-bottom: var(--td-comp-margin-s);
  color: var(--td-text-color-secondary);
}
.order-goods__heading strong {
  font: var(--td-font-mark-medium);
  color: var(--td-text-color-primary);
}
.order-card__header {
  border-left: 3px solid var(--order-identity-color);
  padding-left: calc(var(--td-comp-paddingLR-xl) - 3px);
}
.order-card .metric-band:last-child {
  margin-bottom: var(--td-comp-margin-l);
}
.order-card .metric-band {
  margin: 0 var(--td-comp-margin-xl);
  border-radius: var(--td-radius-medium);
}
.order-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s) var(--td-comp-margin-xl);
  color: var(--td-text-color-primary);
  font: var(--td-font-body-medium);
}
.order-meta > div {
  display: flex;
  gap: var(--td-comp-margin-s);
  align-items: center;
  flex-wrap: wrap;
}
.meta-label,
.meta-phone {
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.meta-secondary {
  font: var(--td-font-body-small);
}
.customer-name {
  font: var(--td-font-mark-medium);
}
.order-summary__business {
  display: grid;
  grid-template-columns: 1fr 1.12fr 1.3fr 0.65fr;
  gap: var(--td-comp-margin-xl);
  align-items: start;
  color: var(--td-text-color-primary);
}
.order-metric {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--td-comp-margin-xs);
  min-width: 0;
}
.order-metric__label {
  color: var(--td-text-color-secondary);
  font: var(--td-font-body-small);
  margin-bottom: var(--td-comp-margin-xs);
}
.order-metric--custom {
  color: var(--td-brand-color);
  font: var(--td-font-mark-medium);
}
.money {
  display: flex;
  gap: var(--td-comp-margin-xs);
  align-items: baseline;
  white-space: nowrap;
}
.money > span {
  font: var(--td-font-mark-medium);
}
.money strong {
  font: var(--td-font-title-large);
}
.order-metric__received {
  font: var(--td-font-mark-medium);
  white-space: nowrap;
}
.order-metric__outstanding {
  color: var(--td-warning-color);
  font: var(--td-font-body-small);
}
.order-metric__paid {
  color: var(--td-success-color);
  font: var(--td-font-body-small);
}
.shipping-value {
  display: flex;
  gap: var(--td-comp-margin-s);
  align-items: center;
  flex-wrap: wrap;
}
.order-metric__progress-label {
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.order-metric :deep(.t-progress) {
  width: 100%;
  max-width: 180px;
  margin-top: var(--td-comp-margin-xs);
}
@container orders (width > 1040px) {
  .order-summary__business.has-custom-items {
    grid-template-columns: 1fr 1.12fr 1.3fr 0.9fr 0.65fr;
  }
}
@container orders (max-width:1040px) {
  .order-summary__business {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--td-comp-margin-l) var(--td-comp-margin-xl);
  }
}
</style>
