<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page zdm-admin-responsive-page" :class="{ 'page--form': editingId }">
        <StoreFinishedEditor
          v-if="editingId && current && current.productId === editingId && priceEditable"
          :key="editingId"
          :product="current"
          @cancel="closeEdit"
          @saved="finishEdit"
        />
        <t-loading v-else-if="editingId" :loading="contentLoading" />
        <AdminListLayout v-else-if="tabs.length" class="finished-list-layout">
          <template #toolbar>
            <div class="list-controls">
              <t-tabs
                v-if="tabs.length > 1"
                :value="activeTab"
                class="status-tabs"
                @change="
                  activeTab = String($event) as StoreFinishedTab;
                  resetSelection();
                "
              >
                <t-tab-panel v-for="tab in tabs" :key="tab.value" :value="tab.value" :label="tab.label" />
              </t-tabs>
              <t-form class="zdm-admin-filter-form zdm-standard-query" label-width="80px" :data="filter" colon>
                <div class="filter-row">
                  <div class="filter-fields pool-filter-fields">
                    <t-form-item label="商品">
                      <t-input
                        v-model="filter.keyword"
                        clearable
                        data-query-search-scope="商品名称/ID/编号"
                        placeholder="请输入商品名称/ID/编号"
                      />
                    </t-form-item>
                    <t-form-item label="商品分类">
                      <t-select-input
                        :value="filter.category"
                        :value-display="filter.category == null ? undefined : categoriesById.get(filter.category)?.name"
                        :popup-visible="listCategoryVisible"
                        :popup-props="{
                          placement: 'bottom-left',
                          overlayInnerStyle: { width: 'auto' },
                          popperOptions: { modifiers: [{ name: 'flip', enabled: false }] },
                        }"
                        clearable
                        placeholder="请选择商品分类"
                        @popup-visible-change="listCategoryVisible = $event"
                        @clear="filter.category = undefined"
                      >
                        <template #suffixIcon
                          ><t-icon :name="listCategoryVisible ? 'chevron-up' : 'chevron-down'"
                        /></template>
                        <template #panel>
                          <t-cascader-panel
                            v-if="listCategoryVisible"
                            :value="filter.category ?? ''"
                            :options="listCategoryOptions"
                            check-strictly
                            trigger="hover"
                            @change="changeListCategory"
                          />
                        </template>
                      </t-select-input>
                    </t-form-item>
                    <t-form-item v-if="categoryAdjustmentAvailable" label-width="0">
                      <t-checkbox v-model="filter.needsCategoryAdjustment">待调整分类</t-checkbox>
                    </t-form-item>
                  </div>
                  <div class="filter-actions">
                    <t-button :theme="buttonTheme('search')" @click="searchList">
                      <template #icon><t-icon name="search" /></template>查询
                    </t-button>
                    <t-button :theme="buttonTheme('reset')" variant="base" @click="resetFilter">
                      <template #icon><t-icon name="refresh" /></template>重置
                    </t-button>
                  </div>
                </div>
              </t-form>
              <AdminListToolbar
                :has-actions="storeToolbarActions.length > 0"
                :selected-count="selected.length"
                :has-batch-actions="hasBatchActions"
                :has-auxiliary="canGlobal('operation-log.view')"
                ><t-button
                  v-for="action in storeToolbarActions"
                  :key="action.id === 'batch' ? batchAction?.kind : action.id"
                  :theme="
                    buttonTheme(
                      buttonFunctionFor('store-toolbar', action.id === 'batch' ? batchAction!.kind : action.id),
                    )
                  "
                  :variant="action.variant"
                  :class="action.className"
                  :disabled="action.disabled"
                  @click="handleStoreToolbarAction(action.id)"
                >
                  <template v-if="action.icon" #icon><t-icon :name="action.icon" /></template>
                  {{ action.label }} </t-button
                ><template #auxiliary
                  ><t-button
                    v-if="canGlobal('operation-log.view')"
                    :theme="buttonTheme('logs')"
                    variant="outline"
                    @click="openLogs"
                    >操作日志</t-button
                  ></template
                ></AdminListToolbar
              >
            </div>
          </template>
          <template #table>
            <t-table
              :key="activeTab"
              class="finished-stock-table"
              row-key="productId"
              :data="pageRows"
              :columns="columns"
              :sort="tableSort"
              :sort-icon="stateActivitySortIcon"
              :loading="contentLoading || availabilityIndicator"
              hover
              table-layout="fixed"
              @sort-change="onTimeSortChange"
            >
              <template #selectTitle
                ><t-checkbox :checked="pageAllSelected" :indeterminate="pagePartlySelected" @change="togglePage"
              /></template>
              <template #select="{ row }"
                ><t-checkbox
                  :checked="selectedIds.has(row.productId)"
                  @change="(checked: boolean) => toggleRow(row, checked)"
              /></template>
              <template #product="{ row }">
                <ProductListIdentity
                  :name="row.name"
                    :spec-changed="hasPendingCatalogSpecChanges(row)"
                  :product-id="row.productId"
                  :status="activeTab === 'all' ? row.effectiveStatus : undefined"
                  :upstream-states="row.upstreamStates"
                />
              </template>
              <template #imageUrl="{ row }">
                <button
                  class="product-image preview-trigger"
                  type="button"
                  title="点击查看大图"
                  @click="previewRowImage(row)"
                >
                  <img v-if="row.imageUrl" :src="row.imageUrl" :alt="row.name" />
                  <img v-else src="@/pages/store-services/default-image.png" draggable="false" alt="暂无商品图片" />
                </button>
              </template>
              <template #storeCategory="{ row }">
                <div>{{ categoriesById.get(row.storeCategoryId)?.name || '-' }}</div>
                <t-tooltip
                  v-if="categoryAdjustmentFor(row)"
                  :content="categoryAdjustmentFor(row)?.description"
                  placement="bottom"
                >
                  <t-tag theme="danger" variant="light" size="small" title="">{{ categoryAdjustmentFor(row)?.label }}</t-tag>
                </t-tooltip>
              </template>
              <template #salePrice="{ row }">
                <div v-for="line in storeSalePriceLines(row.skus)" :key="line">{{ line }}</div>
              </template>
              <template #totalStock="{ row }">{{ row.totalStock ?? 0 }}</template>
              <template #createdAt="{ row }">{{ time(row.createdAt) }}</template>
              <template #stateOperatorName="{ row }"
                ><span>{{ row.stateOperatorName || '历史记录未记录' }}</span></template
              >
              <template #stateOperatedAt="{ row }">{{
                row.stateOperatedAt ? formatProductDateTime(row.stateOperatedAt) : '历史记录未记录'
              }}</template>
              <template #warehouseEntry="{ row }"><WarehouseEntryInformation :entry="row" /></template>
              <template #operation="{ row }">
                <div class="table-actions">
                  <t-link
                    v-for="action in storeRowButtons(row)"
                    :key="action.id"
                    :theme="buttonTheme(buttonFunctionFor('stock', action.id))"
                    hover="color"
                    :disabled="operations.pending(`${action.id}:${row.productId}`)"
                    @click="handleStoreRowButton(action.id, row)"
                    ><template #prefix-icon>
                      <span class="row-loading-slot">
                        <t-loading v-if="operations.checkingIndicator(`${action.id}:${row.productId}`)" size="small" />
                      </span>
                    </template>{{ action.label }}</t-link
                  >
                </div>
              </template>
              <template #empty>暂无商品</template>
            </t-table>
          </template>
          <template #pagination>
            <AdminPagination
              :current="page"
              :page-size="pageSize"
              :total="filteredRows.length"
              :page-size-options="[10, 20, 50]"
              @update:current="page = $event"
              @update:page-size="pageSize = $event"
            />
          </template>
        </AdminListLayout>
        <template v-else>
          <AdminListToolbar :has-auxiliary="canGlobal('operation-log.view')">
            <template #auxiliary>
              <t-button
                v-if="canGlobal('operation-log.view')"
                :theme="buttonTheme('logs')"
                variant="outline"
                @click="openLogs"
                >操作日志</t-button
              >
            </template>
          </AdminListToolbar>
          <t-empty :description="`暂无${commodity.label}管理权限`" />
        </template>
      </main>
    </div>

    <t-drawer :visible="detailVisible || detailIndicator" @close="closeProductDetail" header="商品详情" size="min(1200px, 100%)" :footer="false">
      <t-loading v-if="detailIndicator" />
      <StoreProductDetail v-else-if="current && detailVisible" :product="current" />
    </t-drawer>

    <AdminDialog
      v-model:visible="offShelfVisible"
      :confirmation="operationConfirmation('下架', Boolean(pendingOffShelf?.batch))"
      confirm-function="off-shelf"
      :header="pendingOffShelf?.batch ? '批量下架商品' : '下架商品'"
      :width="pendingOffShelf?.batch ? '520px' : '500px'"
      :confirm-btn="{ loading: confirmOffShelfPending }"
      @confirm="confirmOffShelfOnce"
      @cancel="offShelfVisible = false"
      @close="offShelfVisible = false"
    >
      <t-form ref="offShelfFormRoot" :data="offShelf" label-width="100px" colon>
        <t-form-item label="下架原因" required-mark
          ><t-select
            v-bind="offShelfFeedback.field('reason', offShelf.reason)"
            v-model="offShelf.reason"
            placeholder="请选择下架原因"
            ><t-option value="商品暂停售卖" label="商品暂停售卖" /><t-option
              value="商品信息调整"
              label="商品信息调整" /><t-option value="其他" label="其他" /></t-select
        ></t-form-item>
        <t-form-item label="详细说明" v-bind="offShelfFeedback.field('detail', offShelf.detail)"
          ><t-textarea v-model="offShelf.detail" :maxlength="100" placeholder="请输入详细说明" :autosize="{}"
        /></t-form-item>
      </t-form>
    </AdminDialog>
    <AdminConfirmDialog
      :function="confirm ? buttonFunctionFor('store-confirm', confirm.kind) : 'close'"
      :visible="Boolean(confirm)"
      :loading="confirming || (confirm?.kind === 'shelf' && operations.pending(`shelf:${confirm.product?.productId}`))"
      :action="confirm?.label || ''"
      object-type="商品"
      :description="confirm ? batchConfirmDescriptions[confirm.kind] : undefined"
      :object-name="confirm?.product?.name"
      @confirm="runConfirmed"
      @cancel="confirm = null"
      @close="confirm = null"
      @update:visible="!$event && (confirm = null)"
    />

    <ProductOperationLogTemplate
      v-model:visible="logsVisible"
      v-model:detail-visible="logDetailVisible"
      :records="logRows"
      :detail="logDetailRow"
      :total="logTotal"
      :loading="logLoading"
      :filter="logFilter"
      :pagination="logPagination"
      :type-options="logTypeOptions"
      operation-type-popup-min-width="240px"
      subject-label="商品"
      keyword-placeholder="商品名称/ID"
      :status-label="stateLabel"
      :format-time="time"
      :source-label="() => '合伙人门店'"
      :summary-label="finishedProductOperationSummary"
      @filter-change="updateLogFilter"
      @search="searchLogs"
      @reset="resetLogFilter"
      @page-change="changeLogPage"
      @open-detail="openLogDetail"
    >
      <template #detail>
        <FinishedCreationSnapshot
          v-if="logDetailRow?.operationType === 'SELECT' && Object.keys(logChanges).length"
          :snapshot="logSnapshot"
          :media="logMedia"
          :rich-text="logAfterHtml"
          store-mode
          @preview="previewLogMedia"
        />
        <FinishedEditChanges
          v-else-if="Object.keys(logChanges).length"
          :changes="logChanges"
          :media="logMedia"
          before-html=""
          :after-html="logAfterHtml"
          store-mode
          @preview="previewLogMedia"
        />
      </template>
    </ProductOperationLogTemplate>
    <AdminMediaPreviewDialog
      :visible="Boolean(logVideoPreview)"
      header="商品视频"
      @confirm="logVideoPreview = null"
      @close="logVideoPreview = null"
      @update:visible="!$event && (logVideoPreview = null)"
    >
      <video v-if="logVideoPreview" :src="logVideoPreview" controls autoplay playsinline class="log-video-preview" />
    </AdminMediaPreviewDialog>
    <AdminMediaPreviewDialog
      :visible="Boolean(imagePreview)"
      header="商品主图"
      @close="imagePreview = null"
      @update:visible="!$event && (imagePreview = null)"
    >
      <img v-if="imagePreview" :src="imagePreview" alt="商品主图" />
    </AdminMediaPreviewDialog>
    <StoreBatchCategoryDialog
      v-if="categoryDialog && canSetCategory"
      :categories="listCategories"
      :busy="submittingCategory"
      @cancel="categoryDialog = false"
      @submit="submitCategory"
    />
    <OperationsBatchShelfResult
      v-model:visible="allBatchResultVisible"
      :result="allBatchResult"
      :operation="batchOperation"
    />
  </div>
</template>

<script setup lang="ts">
import { hasPendingCatalogSpecChanges } from '@/services/catalogSpecChanges';
import { useServerFields } from '@/utils/serverFieldValidation';
import { useContentRequest } from '@/composables/useContentRequest';
import { usePendingAction } from '@/composables/usePendingAction';
import { useDelayedLoading } from '@/composables/useDelayedLoading';
import { OperationBlockedError } from '@/services/http';
import { useOperationPreflight, requireCondition } from '@/composables/useOperationPreflight';
import { useListBatchSelection } from '@/components/foundation';
import { deleteProductsBatch } from '@/services/productBatchDelete';
import { canBatchDelete } from '@/services/productBatchPermissions';
import { batchRequestError } from '@/services/productBatchFeedback';
import StoreBatchCategoryDialog from './StoreBatchCategoryDialog.vue';
import { storeCategoryTree } from './storeCategoryTree';
import { storeSalePriceLines } from './storeSalePriceLines';
import OperationsBatchShelfResult from '@/components/OperationsBatchShelfResult.vue';
import { shelfProductsFromAll } from '@/services/productAllBatchShelf';
import { storeEditVersions, type StoreProductSelection } from '@/services/storeProductSelection';
import type { BatchShelfResult } from '@/services/operationsBatchShelf';
const batchOperation = ref<'上架' | '删除' | '设置分类'>('上架');
const allBatchResultVisible = ref(false);
const allBatchResult = ref<BatchShelfResult>({ total: 0, successCount: 0, failureCount: 0, failures: [] });
import ProductListIdentity, { productIdentityColumnWidth } from '@/components/ProductListIdentity.vue';
import {
  initialProductListTab,
  isAllProductStatus,
  productCreationColumns,
  sortProductsByCreation,
} from '@/services/productAllView';
import WarehouseEntryInformation from '@/components/WarehouseEntryInformation.vue';
import { useStateActivitySort } from '@/composables/useStateActivitySort';
import { useCommodityModule } from '@/composables/useCommodityModule';
const commodity = useCommodityModule();

import { operationConfirmation } from '@/components/foundation/actions/confirmation';
import { buttonTheme, buttonFunctionFor } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import { useFormFeedback } from '@/utils/formValidation';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import { formatProductDateTime } from '@/utils/formatProductDateTime';
import { stateActivitySortIcon, stateActivityColumns, sortByStateActivity } from '@/services/productStateActivity';
import FinishedCreationSnapshot from '../management/components/FinishedCreationSnapshot.vue';
import type { FinishedStockToolbarAction, FinishedStockRowAction } from '../shared/finishedStockPageModel';
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useStoreFinishedLogs } from './useStoreFinishedLogs';
import type { PrimaryTableCol, TableRowData } from 'tdesign-vue-next';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import AdminTopNav from '@/components/AdminTopNav.vue';
import { finishedStockActions } from '../shared/finishedStockActions';
import { AdminConfirmDialog, AdminDialog, AdminMediaPreviewDialog, adminFeedback, getSafeErrorMessage } from '@/components/foundation';
import { hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import ProductOperationLogTemplate from '@/components/product-logs/ProductOperationLogTemplate.vue';
import { finishedProductOperationSummary } from '@/services/productOperationLog';
import {
  type StoreFinishedEditCategory,
  type StoreFinishedProduct,
  type StoreFinishedStatus,
} from '@/services/storeFinishedStock';
const {
  changeStoreFinishedStatus,
  changeStoreFinishedStatusBatch,
  clearStoreFinishedRecycle,
  getStoreFinishedProduct,
  listStoreCategories,
  setStoreCategories,
  listStoreFinishedProducts,
  purgeStoreFinishedProduct,
  purgeStoreFinishedProducts,
} = commodity.store;
import { useRoute, useRouter } from 'vue-router';
import StoreFinishedEditor from './StoreFinishedEditor.vue';
import FinishedEditChanges from '../management/components/FinishedEditChanges.vue';
import StoreProductDetail from '../shared/StoreFinishedStockDetailAdapter.vue';
import { AdminListLayout, AdminPagination } from '@/components/foundation';
const route = useRoute();
const router = useRouter();
const editingId = computed(() => (route.name === commodity.storeEditRoute ? Number(route.params.id) : null));
const storeContext = computed(() => {
  const user = getLoginUser();
  return [user.tenantId, user.storeId, user.identityId].join(':');
});
const prefix = `store.${commodity.moduleKey}`;
const can = (tab: string, action: string) => hasPermission(getLoginUser(), `${prefix}.${tab}.${action}`);
const canGlobal = (action: string) => hasPermission(getLoginUser(), `${prefix}.${action}`);
const statusLabels: Record<string, string> = {
  all: '全部',
  warehouse: '仓库中',
  selling: '已上架',
  soldOut: '已售完',
  recycle: '回收站',
  purged: '已彻底删除',
};
const tabOrder: StoreFinishedStatus[] = ['warehouse', 'selling', 'soldOut', 'recycle'];
const tabs = computed(() =>
  (['all', ...tabOrder] as StoreFinishedTab[])
    .filter(
      (tab) =>
        can(tab === 'soldOut' ? 'sold-out' : tab, 'view') &&
        (tab !== 'all' || can('warehouse', 'view') || can('selling', 'view')),
    )
    .map((value) => ({
      value,
      label: `${statusLabels[value]}（${rows.value.filter((item) => (value === 'all' ? isAllProductStatus(item.effectiveStatus) && can(item.effectiveStatus, 'view') : item.effectiveStatus === value)).length}）`,
    })),
);
type StoreFinishedTab = StoreFinishedStatus | 'all';
const activeTab = ref<StoreFinishedTab>(initialProductListTab(route.query.tab));
const operations = useOperationPreflight(() => activeTab.value);

const { descending, tableSort, toggleTimeSort, onTimeSortChange } = useStateActivitySort(activeTab, () => {
  page.value = 1;
});
const activeScope = computed(() => (activeTab.value === 'soldOut' ? 'sold-out' : activeTab.value));
const categoryAdjustmentAvailable = computed(() => activeTab.value === 'all' || isAllProductStatus(activeTab.value));
const rows = ref<StoreFinishedProduct[]>([]);
const loading = ref(false);
const page = ref(1);
const pageSize = ref(10);
interface StoreListFilter {
  keyword: string;
  category?: number;
  needsCategoryAdjustment: boolean;
}
const filter = reactive<StoreListFilter>({ keyword: '', needsCategoryAdjustment: false });
const appliedFilter = reactive<StoreListFilter>({ ...filter });
const filterCategoryAdjustment = computed(() => categoryAdjustmentAvailable.value && appliedFilter.needsCategoryAdjustment);
type PoolCategoryOption = { value: number; label: string; children?: PoolCategoryOption[] };
const listCategories = ref<StoreFinishedEditCategory[]>([]);
const categoriesById = computed(() => new Map(listCategories.value.map(item => [item.id, item])));
const categoryAdjustmentMessages = {
  disabled: {
    label: '分类已停用',
    description: '该分类已停用，请重新选择分类，否则影响商品在用户端的展示。',
  },
  nonLeaf: {
    label: '分类层级调整',
    description: '该分类的层级有调整，请重新选择分类，否则影响商品在用户端的展示。',
  },
};
const categoryAdjustments = computed(() => {
  const tree = storeCategoryTree(listCategories.value);
  const adjustments = new Map<number, { label: string; description: string }>();
  for (const category of listCategories.value) {
    if (category.status === 'disabled') {
      adjustments.set(category.id, categoryAdjustmentMessages.disabled);
    } else if (tree.enabledIds.has(category.id) && !tree.leafIds.has(category.id)) {
      adjustments.set(category.id, categoryAdjustmentMessages.nonLeaf);
    }
  }
  return adjustments;
});
const listCategoryVisible = ref(false);
const listCategoryOptions = computed(() => {
  const build = (parentId?: number, visited = new Set<number>()): PoolCategoryOption[] =>
    listCategories.value
      .filter((item) => (item.parentId ?? undefined) === parentId && !visited.has(item.id))
      .map((item) => {
        const children = build(item.id, new Set([...visited, item.id]));
        return { value: item.id, label: item.name, ...(children.length ? { children } : {}) };
      });
  return build();
});
function changeListCategory(value: unknown) {
  if (typeof value !== 'number') return;
  filter.category = value;
  listCategoryVisible.value = false;
}
function searchList() {
  if (categoryAdjustmentAvailable.value) {
    if (appliedFilter.needsCategoryAdjustment !== filter.needsCategoryAdjustment) resetSelection();
    appliedFilter.needsCategoryAdjustment = filter.needsCategoryAdjustment;
  }
  appliedFilter.keyword = filter.keyword.trim();
  appliedFilter.category = filter.category;
  page.value = 1;
  listCategoryVisible.value = false;
}
function matchesListCategory(categoryId?: number | null) {
  if (appliedFilter.category == null) return true;
  const visited = new Set<number>();
  let current = categoryId;
  while (current != null && !visited.has(current)) {
    if (current === appliedFilter.category) return true;
    visited.add(current);
    current = categoriesById.value.get(current)?.parentId;
  }
  return false;
}
function categoryAdjustmentFor(row: StoreFinishedProduct) {
  if (row.storeCategoryId == null || !isAllProductStatus(row.effectiveStatus)) return undefined;
  return categoryAdjustments.value.get(row.storeCategoryId);
}
const selected = ref<StoreProductSelection[]>([]);
const selectedIds = computed(() => new Set(selected.value.map(row => row.productId)));

const confirming = ref(false);
const batchConfirmDescriptions: Partial<Record<ActionKind, string>> = {
  'batch-delete': `是否批量删除所选${commodity.label}？删除成功的商品将进入回收站。`,
  'batch-shelf': `是否批量上架所选${commodity.label}？`,
  'batch-restore': `是否将所选${commodity.label}放回仓库？`,
  'batch-purge': `是否批量彻底删除所选${commodity.label}？`,
  clear: '是否清空回收站？',
};
const submittingOffShelf = ref(false);
const filteredRows = computed(() =>
  (activeTab.value === 'all'
    ? sortProductsByCreation(rows.value, descending.value)
    : sortByStateActivity(descending.value ? rows.value : [...rows.value].reverse(), descending.value)
  ).filter(
    (row) =>
      (activeTab.value === 'all'
        ? isAllProductStatus(row.effectiveStatus) && can(row.effectiveStatus, 'view')
        : row.effectiveStatus === activeTab.value) &&
      (!appliedFilter.keyword || `${row.name} ${row.productId}`.includes(appliedFilter.keyword)) &&
      matchesListCategory(row.storeCategoryId) &&
      (!filterCategoryAdjustment.value || categoryAdjustmentFor(row)),
  ),
);
const pageRows = computed(() =>
  filteredRows.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value),
);
watch(
  () => filteredRows.value.length,
  (total) => {
    if (activeTab.value === 'all' || filterCategoryAdjustment.value) {
      page.value = Math.min(page.value, Math.max(1, Math.ceil(total / pageSize.value)));
    }
  },
);
const selectablePageIds = computed(() => pageRows.value.map((row) => row.productId));
const pageAllSelected = computed(
  () => selectablePageIds.value.length > 0 && selectablePageIds.value.every((id) => selectedIds.value.has(id)),
);
const pagePartlySelected = computed(
  () => !pageAllSelected.value && selectablePageIds.value.some((id) => selectedIds.value.has(id)),
);
const current = ref<StoreFinishedProduct | null>(null);
const detailVisible = ref(false);
const imagePreview = ref<string | null>(null);
const logVideoPreview = ref<string | null>(null);
function previewLogMedia(resource: { available: boolean; url?: string; mediaType: string }) {
  if (!resource.available || !resource.url) return;
  if (resource.mediaType === 'video') logVideoPreview.value = resource.url;
  else imagePreview.value = resource.url;
}
const priceEditable = computed(() =>
  Boolean(
    current.value &&
    ['warehouse', 'selling'].includes(current.value.effectiveStatus) &&
    can(current.value.effectiveStatus, 'edit'),
  ),
);
const offShelfVisible = ref(false);
const offShelfFormRoot = ref();
const offShelfFeedback = useFormFeedback(offShelfVisible);
const offShelf = reactive({ reason: '', detail: '' });
const pendingOffShelf = ref<{ products: StoreProductSelection[]; batch: boolean } | null>(null);
type ActionKind =
  'batch-delete' | 'shelf' | 'delete' | 'restore' | 'purge' | 'batch-shelf' | 'batch-restore' | 'batch-purge' | 'clear';
const confirm = ref<{ kind: ActionKind; label: string; product?: StoreFinishedProduct; products?: StoreProductSelection[] } | null>(null);
const {
  logsVisible,
  logTotal,
  logLoading,
  logDetailVisible,
  logDetailRow,
  logChanges,
  logSnapshot,
  logMedia,
  logAfterHtml,
  logFilter,
  logPagination,
  logTypeOptions,
  logRows,
  openLogDetail,
  updateLogFilter,
  changeLogPage,
  openLogs,
  searchLogs,
  resetLogFilter,
} = useStoreFinishedLogs(stateLabel);
const batchActions: Record<string, { kind: ActionKind | 'off-shelf'; label: string; permission: string }> = {
  warehouse: { kind: 'batch-shelf', label: '批量上架', permission: 'batch-shelf' },
  selling: { kind: 'off-shelf', label: '批量下架', permission: 'batch-off-shelf' },
  recycle: { kind: 'batch-restore', label: '批量放回仓库', permission: 'batch-restore' },
};
const batchAction = computed(() => {
  const action = batchActions[activeTab.value === 'all' ? 'warehouse' : activeTab.value];
  return action &&
    (action.kind === 'batch-shelf' ? canGlobal('batch-shelf') : can(activeScope.value, action.permission))
    ? action
    : null;
});
const categoryDialog = ref(false);
const submittingCategory = ref(false);
const canSetCategory = computed(() => activeTab.value === 'all'
  ? can('warehouse', 'batch-set-category') && can('selling', 'batch-set-category')
  : ['warehouse', 'selling'].includes(activeTab.value) && can(activeTab.value, 'batch-set-category'));
watch([activeTab, canSetCategory], () => { categoryDialog.value = false; });
async function submitCategory(categoryId: number) {
  if (!categoryDialog.value || !canSetCategory.value || submittingCategory.value || !selected.value.length) return;
  const products = [...selected.value];
  const tab = activeTab.value;
  const isCurrent = captureSelectionContext();
  submittingCategory.value = true;
  try {
    const result = await setStoreCategories(products, categoryId, tab);
    if (!isCurrent()) return;
    batchOperation.value = '设置分类';
    allBatchResult.value = result;
    categoryDialog.value = false;
    selected.value = [];
    allBatchResultVisible.value = true;
    await load();
  } catch (error) {
    if (isCurrent()) adminFeedback.error(batchRequestError(error, '设置分类'));
  } finally {
    submittingCategory.value = false;
  }
}
const storeToolbarActions = computed<FinishedStockToolbarAction[]>(() => [
  ...(['all', 'warehouse'].includes(activeTab.value) && canGlobal('select')
    ? [{ id: 'select', label: '选品中心', icon: 'add' }]
    : []),
  ...(batchAction.value
    ? [
        {
          id: 'batch',
          batch: true,
          label: batchAction.value.label,
          disabled: !selected.value.length,

          icon:
            batchAction.value.kind === 'off-shelf'
              ? 'download'
              : batchAction.value.kind === 'batch-restore'
                ? 'rollback'
                : 'upload',
          className: batchAction.value.kind === 'off-shelf' ? 'brown-button' : undefined,
        },
      ]
    : []),
  ...(canSetCategory.value ? [{ id: 'batch-set-category', batch: true, label: '批量设置分类', icon: 'edit', disabled: !selected.value.length }] : []),
  ...(canBatchDelete(activeTab.value, can)
    ? [{ id: 'batch-delete', batch: true, label: '批量删除', icon: 'delete', disabled: !selected.value.length }]
    : []),
  ...(activeTab.value === 'recycle' && can('recycle', 'batch-purge')
    ? [
        {
          id: 'batch-purge',
          batch: true,
          label: '批量彻底删除',
          disabled: !selected.value.length,

          variant: 'base' as const,
          icon: 'delete',
          className: 'deep-danger-button',
        },
      ]
    : []),
  ...(activeTab.value === 'recycle' && can('recycle', 'clear')
    ? [{ id: 'clear', label: '清空回收站', variant: 'base' as const, icon: 'clear' }]
    : []),
]);
const { hasBatchActions, selectionColumns, captureSelectionContext } = useListBatchSelection(
  storeToolbarActions,
  selected,
  () => storeContext.value + '/' + activeTab.value,
);
const storeRowButtons = (row: StoreFinishedProduct): FinishedStockRowAction[] =>
  finishedStockActions[row.effectiveStatus]
    .filter((action) => action.id !== 'shelf' || !row.sourceUnavailable)
    .filter((action) => can(row.effectiveStatus === 'soldOut' ? 'sold-out' : row.effectiveStatus, action.permission))
    .map((action) => ({ id: action.id, label: action.label }));
const handleStoreToolbarAction = (action: string) => {
  if (action === 'select') void openPool();
  else if (action === 'batch-set-category' && selected.value.length && canSetCategory.value) categoryDialog.value = true;
  else if (action === 'batch') prepareBatch();
  else if (action === 'batch-delete' && selected.value.length)
    confirm.value = { kind: 'batch-delete', label: '批量删除', products: [...selected.value] };
  else if (action === 'batch-purge') {
    if (!selected.value.length) {
      adminFeedback.warning('请先选择商品');
      return;
    }
    confirm.value = { kind: 'batch-purge', label: '批量彻底删除', products: [...selected.value] };
  } else if (action === 'clear') confirm.value = { kind: 'clear', label: '清空回收站' };
};
const handleStoreRowButton = async (action: string, row: StoreFinishedProduct) => {
  operations.select(`${action}:${row.productId}`);
  if (action === 'shelf') {
    await operations.check(`shelf:${row.productId}`, async () => {
      const current = operations.capture();
      if (await refreshAvailability([row], current, true)) {
        requireCondition(await commodity.store.checkStoreProductShelf(row.productId));
      }
    }, () => prepareAction('shelf', row));
    return;
  }
  const currentAction = operations.capture();
  if (!['detail', 'purge'].includes(action) && !(await refreshAvailability([row], currentAction))) return;
  if (!currentAction()) return;
  if (action === 'detail') void openDetail(row);
  else if (action === 'edit') void router.push({ name: commodity.storeEditRoute, params: { id: row.productId } });
  else prepareAction(action === 'offShelf' ? 'off-shelf' : (action as ActionKind), row);
};
const baseColumns: PrimaryTableCol<TableRowData>[] = [
  { colKey: 'select', title: 'selectTitle', width: 52, align: 'center' },
  { colKey: 'imageUrl', title: '商品主图', width: 96 },
  { colKey: 'product', title: '商品名称/ID', width: productIdentityColumnWidth, minWidth: productIdentityColumnWidth },
];
const operationWidths: Record<StoreFinishedTab, number> = {
  all: 208,
  warehouse: 190,
  selling: 208,
  soldOut: 104,
  recycle: 208,
};
const columns = computed<PrimaryTableCol<TableRowData>[]>(() =>
  selectionColumns(
    [
      ...baseColumns,
      ...(['all', 'warehouse'].includes(activeTab.value)
        ? [{ colKey: 'warehouseEntry', title: '入库类型 / 详细说明', width: 168, minWidth: 168, ellipsisTitle: true }]
        : []),
      { colKey: 'storeCategory', title: '商品分类', minWidth: 120 },
      { colKey: 'salePrice', title: '商品价格', minWidth: 110 },
      ...(activeTab.value === 'all'
        ? productCreationColumns(toggleTimeSort).filter(column => column.colKey !== 'createdByName')
        : stateActivityColumns(activeTab.value, toggleTimeSort).filter(column => column.colKey !== 'stateOperatorName')),
      { colKey: 'operation', title: '操作', width: operationWidths[activeTab.value], align: 'left', fixed: 'right' },
    ],
    'select',
  ),
);
function time(value?: string) {
  return value ? value.replace('T', ' ').slice(0, 16).replaceAll('-', '/') : '—';
}
function stateLabel(value?: string | null) {
  return value ? statusLabels[value] || value : '—';
}
async function load() {
  const context = storeContext.value;
  loading.value = true;
  try {
    const [products, categories] = await Promise.all([listStoreFinishedProducts(), listStoreCategories()]);
    if (context !== storeContext.value) return;
    rows.value = products;
    listCategories.value = categories;
    if (!tabs.value.some((tab) => tab.value === activeTab.value)) activeTab.value = tabs.value[0]?.value ?? 'warehouse';
  } catch (error) {
    if (context === storeContext.value) adminFeedback.error(getSafeErrorMessage(error, '商品加载失败'));
  } finally {
    if (context === storeContext.value) loading.value = false;
  }
}
function resetSelection() {
  selected.value = [];
  page.value = 1;
}
function resetFilter() {
  filter.keyword = '';
  filter.category = undefined;
  if (categoryAdjustmentAvailable.value) filter.needsCategoryAdjustment = false;
  searchList();
}
const availabilityReads = ref(0);
const availabilityIndicator = useDelayedLoading(() => availabilityReads.value > 0);
async function refreshAvailability(products: StoreProductSelection[], isCurrent: () => boolean = () => true, preflight = false) {
  const context = storeContext.value;
  const listWait = !preflight && !confirm.value && !offShelfVisible.value;
  if (listWait) availabilityReads.value++;
  try {
    const latest = await listStoreFinishedProducts();
    if (!isCurrent() || context !== storeContext.value) return false;
    rows.value = latest;
    const versions = new Map(latest.map(row => [row.productId, row.editVersion]));
    selected.value = selected.value.filter(row => versions.has(row.productId));
    const unavailable = products.find(row => versions.get(row.productId) !== row.editVersion || !versions.has(row.productId));
    if (!unavailable) return true;
    const message = versions.has(unavailable.productId) ? '该商品已重新选入，请刷新后再操作' : '商品不存在或不可访问';
    if (preflight) throw new OperationBlockedError(message);
    adminFeedback.warning(message);
    return false;
  } catch (error) {
    if (preflight) throw error;
    if (isCurrent()) adminFeedback.error(getSafeErrorMessage(error, '商品状态核验失败，请重试'));
    return false;
  } finally {
    if (listWait) availabilityReads.value--;
  }
}
async function previewRowImage(row: StoreFinishedProduct) {
  if (!(await refreshAvailability([row]))) return;
  const latest = rows.value.find((item) => item.productId === row.productId);
  if (latest?.imageUrl) imagePreview.value = latest.imageUrl;
}
async function selectProducts(products: StoreProductSelection[], checked: boolean) {
  const isCurrent = captureSelectionContext();
  if (!isCurrent() || !(await refreshAvailability(products, isCurrent)) || !isCurrent()) return;
  const ids = new Set(products.map(row => row.productId));
  if (checked) {
    selected.value = [...selected.value, ...products.filter(row => !selectedIds.value.has(row.productId))
      .map(({ productId, editVersion }) => ({ productId, editVersion }))];
  } else {
    selected.value = selected.value.filter(row => !ids.has(row.productId));
  }
}
function toggleRow(row: StoreProductSelection, checked: boolean) {
  return selectProducts([row], checked);
}
function togglePage(checked: boolean) {
  return selectProducts(pageRows.value, checked);
}
function openPool() {
  const href = router.resolve({ path: '/store/selection-center', query: { view: 'browse' } }).href;
  window.open(href, '_blank', 'noopener');
}
const detailRequest = useContentRequest();
const detailIndicator = detailRequest.indicator;
async function openDetail(row: StoreFinishedProduct) {
  const request = detailRequest.start();
  try {
    const latest = await getStoreFinishedProduct(row.productId);
    if (!request.current()) return;
    current.value = latest;
    rows.value = rows.value.map((item) => (item.productId === latest.productId ? latest : item));
    detailVisible.value = true;
  } catch (error) {
    if (request.current()) adminFeedback.error(getSafeErrorMessage(error, '商品详情加载失败'));
  } finally {
    request.finish();
  }
}
function closeProductDetail() {
  detailRequest.cancel();
  detailVisible.value = false;
}
function closeEdit() {
  return router.push({ name: commodity.storeListRoute });
}
async function finishEdit(product: StoreFinishedProduct) {
  rows.value = rows.value.map((item) => (item.productId === product.productId ? product : item));
  await closeEdit();
  await load();
}
watch(
  editingId,
  async (id, _previous, onCleanup) => {
    if (!id) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    current.value = null;
    loading.value = true;
    try {
      const product = await getStoreFinishedProduct(id);
      if (!active) return;
      current.value = product;
      if (!priceEditable.value) await closeEdit();
    } catch (error) {
      if (!active) return;
      adminFeedback.error(getSafeErrorMessage(error, '商品详情加载失败'));
      await closeEdit();
    } finally {
      if (active) loading.value = false;
    }
  },
  { immediate: true },
);
function prepareAction(kind: ActionKind | 'off-shelf', product: StoreFinishedProduct) {
  if (kind === 'off-shelf') {
    pendingOffShelf.value = { products: [product], batch: false };
    offShelf.reason = '';
    offShelf.detail = '';
    offShelfVisible.value = true;
    return;
  }
  const labels: Record<ActionKind, string> = {
    shelf: '上架',
    delete: '删除至回收站',
    restore: '放回仓库',
    purge: '彻底删除',
    'batch-delete': '批量删除',
    'batch-shelf': '批量上架',
    'batch-restore': '批量放回仓库',
    'batch-purge': '批量彻底删除',
    clear: '清空回收站',
  };
  confirm.value = { kind, label: labels[kind], product };
}
async function prepareBatch() {
  const action = batchAction.value;
  if (!action) return;
  if (!selected.value.length) {
    adminFeedback.warning('请先选择商品');
    return;
  }
  if (action.kind !== 'batch-shelf' && !(await refreshAvailability([...selected.value]))) return;
  if (action.kind === 'off-shelf') {
    pendingOffShelf.value = { products: [...selected.value], batch: true };
    offShelf.reason = '';
    offShelf.detail = '';
    offShelfVisible.value = true;
    return;
  }
  confirm.value = { kind: action.kind, label: action.label, products: [...selected.value] };
}
const beginOffShelfFeedback = useServerFields(
  () => offShelfVisible.value, offShelfFormRoot, () => ({ ...offShelf }),
  (key, message) => offShelfFeedback.reject(key, offShelf[key as keyof typeof offShelf], message),
);
async function confirmOffShelf() {
  if (submittingOffShelf.value) return;
  const pending = pendingOffShelf.value;
  const products = pending?.products;
  if (!pending || !products) return;
  if (!(await refreshAvailability(products)) || pending !== pendingOffShelf.value) {
    offShelfVisible.value = false;
    return;
  }
  if (!offShelf.reason) {
    offShelfFeedback.reject('reason', offShelf.reason, '请选择下架原因');
    return rejectFormSubmission(offShelfFormRoot.value);
  }
  submittingOffShelf.value = true;
  const reportFieldError = beginOffShelfFeedback();
  if (pending.batch) offShelfVisible.value = false;
  try {
    if (pending.batch)
      await Promise.all(
        pending.products.map(async (product) => {
          const changed = await changeStoreFinishedStatusBatch(
            [product],
            'offShelf',
            offShelf.reason,
            offShelf.detail.trim(),
          );
          for (const item of changed) rows.value = rows.value.map((row) => (row.productId === item.productId ? item : row));
        }),
      );
    else await changeStoreFinishedStatus(pending.products[0], 'offShelf', offShelf.reason, offShelf.detail);
    offShelfVisible.value = false;
    selected.value = [];
    adminFeedback.success(pending.batch ? '已批量下架' : '商品已下架');
    await load();
  } catch (error) {
    if (!pending.batch && await reportFieldError(error)) return;
    if (await refreshAvailability(pending.products))
      adminFeedback.error(getSafeErrorMessage(error, pending.batch ? '操作失败' : '下架失败'));
    else offShelfVisible.value = false;
  } finally {
    submittingOffShelf.value = false;
  }
}
async function runConfirmed() {
  const action = confirm.value;
  if (!action || confirming.value) return;
  if (action.kind === 'shelf' && action.product) {
    const product = action.product;
    const id = product.productId;
    return operations.execute(`shelf:${id}`, async (current) => {
      try {
        if (!(await refreshAvailability([product], current, true)) || !current()) return;
        await changeStoreFinishedStatus(product, 'selling');
        if (!current()) return;
        confirm.value = null;
        selected.value = [];
        adminFeedback.success('操作成功');
        await load();
      } catch (error) {
        if (!current()) return;
        confirm.value = null;
        adminFeedback.actionError({ action: '上架', error });
        await refreshAvailability([product], current, true).catch(() => undefined);
      }
    });
  }
  confirming.value = true;
  const products = action.products ?? (action.product ? [action.product] : []);
  try {
    if ((action.kind === 'batch-shelf' || action.kind === 'batch-delete') && action.products) {
      const ids = products.map(row => row.productId);
      const resource = commodity.scope === 'accessory' ? 'store-accessory-products' : 'store-finished-products';
      const versions = storeEditVersions(products);
      batchOperation.value = action.kind === 'batch-delete' ? '删除' : '上架';
      try {
        allBatchResult.value =
          action.kind === 'batch-delete'
            ? await deleteProductsBatch(resource, ids, versions)
            : await shelfProductsFromAll(resource, ids, versions);
      } catch (error) {
        adminFeedback.error(batchRequestError(error, batchOperation.value));
        return;
      }
      selected.value = [];
      confirm.value = null;
      allBatchResultVisible.value = true;
      await load();
      page.value = Math.min(page.value, Math.max(1, Math.ceil(filteredRows.value.length / pageSize.value)));
      return;
    }
    if (!['purge', 'batch-purge', 'clear'].includes(action.kind) && !(await refreshAvailability(products))) {
      confirm.value = null;
      return;
    }
    const selectedCount = action.products?.length ?? 0;
    const recycleCount = rows.value.filter((item) => item.status === 'recycle').length;
    if (action.kind === 'clear') await clearStoreFinishedRecycle();
    else if (action.kind === 'purge' && action.product) await purgeStoreFinishedProduct(action.product);
    else if (action.kind === 'batch-purge' && action.products)
      await Promise.all(
        action.products.map(async (product) => {
          await purgeStoreFinishedProducts([product]);
          rows.value = rows.value.filter(item => item.productId !== product.productId);
        }),
      );
    else {
      const target =
        action.kind === 'shelf' || action.kind === 'batch-shelf'
          ? 'selling'
          : action.kind === 'delete'
            ? 'recycle'
            : 'warehouse';
      if (action.products)
        await Promise.all(
          action.products.map(async (product) => {
            const changed = await changeStoreFinishedStatusBatch([product], target);
            for (const item of changed) rows.value = rows.value.map((row) => (row.productId === item.productId ? item : row));
          }),
        );
      else if (action.product) await changeStoreFinishedStatus(action.product, target);
    }
    confirm.value = null;
    selected.value = [];
    if (action.kind === 'batch-purge') adminFeedback.deleted(`${selectedCount} 个商品`);
    else if (action.kind === 'clear') adminFeedback.deleted(`${recycleCount} 个回收站商品`);
    else adminFeedback.success(action.kind === 'batch-restore' ? '操作已完成' : '操作成功');
    await load();
  } catch (error) {
    if (['purge', 'batch-purge', 'clear'].includes(action.kind) || (await refreshAvailability(products)))
      adminFeedback.error(getSafeErrorMessage(error, '操作失败'));
    else confirm.value = null;
  } finally {
    confirming.value = false;
  }
}
function refreshOnSelectionReturn() {
  void load();
}
onMounted(() => {
  void load();
  window.addEventListener('focus', refreshOnSelectionReturn);
});
onBeforeUnmount(() => window.removeEventListener('focus', refreshOnSelectionReturn));
operations.onInvalidate(() => { confirm.value = null; });
watch(storeContext, () => {
  closeProductDetail();
  current.value = null;
  rows.value = [];
  pendingOffShelf.value = null;
  offShelfVisible.value = false;
  categoryDialog.value = false;
  allBatchResultVisible.value = false;
  if (editingId.value) void closeEdit();
  void load();
}, { flush: 'sync' });

const contentLoading = useDelayedLoading(() => Boolean(loading.value));

const { pending: confirmOffShelfPending, run: confirmOffShelfOnce } = usePendingAction(confirmOffShelf);
</script>
<style scoped>
@import url('./index.css');
</style>
