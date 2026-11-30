<template>
  <AdminPageFrame :class="{ 'bh-detail-sold-out': stockDetail?.record.product.soldOut }">
    <div class="admin-layout">
      <AdminTopNav inert />
      <div class="admin-shell">
        <AdminSideMenu inert />
        <main class="page" :data-layout="variant" aria-label="组合套装">
          <div class="bh-panel">
            <BrowseLayouts :keyword="keyword" @update:keyword="typeKeyword" :variant="variant" :active-tab="status"
              :tabs="tabs" :search-active="searchingCatalog"
              :hits="pageHits" :bundles="searchingCatalog ? [] : pageBundles"
              :matches-recycle-search="status === 'recycle' && applied ? matchesQuery : undefined"
              :recycle-count="recycled.length" :selected-keys="selectedKeys" @select="keys => selectedKeys = keys"
              @tab="setStatus" @search="search" @reset="reset" @create="edit()" @action="handle" @bulk="handleBulk" @detail="openDetail">
              <template v-if="selectedLayout" #filter-keyword>
                <ProductAutocomplete :key="status" :keyword="keyword" :matches="memberSuggestions"
                  @input="typeKeyword" @choose="chooseMember" @enter="search" />
              </template>
            </BrowseLayouts>
            <footer v-if="selectedLayout || count" class="bh-pagination">
              <t-pagination v-model:current="page" :page-size="pageSize" :total="count"
                :total-content="'共 ' + count + (searchingCatalog ? ' 款商品' : ' 套')"
                :show-page-size="false" :show-jumper="false" />
            </footer>
          </div>
        </main>
      </div>
    </div>
    <Transition name="ds-editor" appear :css="dragSelection">
      <div v-if="editing" :class="{ 'bh-editor-layer': selectedLayout }" :inert="Boolean(stockDetail)">
        <BundleEditor :original="editing.bundle" :draft="editing.draft" :plan="editorPlan" :drag-selection="dragSelection"
          :bundles="availableBundles" :catalog="catalog" :priced="selectedLayout" :detail-product="stockDetail?.product"
          @cancel="editing = null" @save="save" @detail="openDetail" />
      </div>
    </Transition>
    <AdminConfirmDialog v-if="pending" :visible="!stockDetail" :action="registeredLabel" :object-type="selectedLayout ? '组合套装' : '套装'"
      :function="pendingFunction" :title="bundleConfirmation?.title ?? ('是否' + pendingLabel)" :batch="pending.batch"
      @confirm="applyAction" @update:visible="value => { if (!value) pending = null }">
      <template v-if="bundleConfirmation">
        <p class="bh-confirm-message">{{ bundleConfirmation.message }}</p>
        <ul v-if="bundleConfirmation.members" class="bh-confirm-members" aria-label="套装商品清单">
          <li v-for="{ product, quantity, hint } in bundleConfirmation.members" :key="product.id">
            <button v-if="isStockProduct(product)" type="button" class="bh-detail-link" :class="{ 'bh-inactive-name': !!hint }"
              :title="hint" @click="openDetail(product)">{{ product.name }}</button>
            <span v-else :class="{ 'bh-inactive-name': !!hint }" :title="hint">{{ product.name }}</span>
            <span class="bh-quantity">×{{ quantity }}</span>
          </li>
        </ul>
      </template>
      <template v-else>{{ description }}</template>
    </AdminConfirmDialog>
    <AdminDialog v-if="batchResult" :visible="true" :header="'批量' + batchResult.operation + '结果'"
      confirm-function="close" :confirmation="{ kind: 'acknowledgement', action: 'productBatchShelfResult' }" :cancel-btn="null"
      @confirm="batchResult = null" @close="batchResult = null" @update:visible="value => { if (!value) batchResult = null }">
      <t-typography-paragraph>成功{{ batchResult.operation }} {{ batchResult.successCount }} 套，失败 {{ batchResult.alreadySelling.length }} 套。</t-typography-paragraph>
      <t-table v-if="batchResult.alreadySelling.length" row-key="ids" table-layout="auto"
        :columns="[{ colKey: 'ids', title: '套装 ID' }, { colKey: 'reason', title: '失败原因' }]"
        :data="[{ ids: batchResult.alreadySelling.join('、'), reason: alreadySellingReason }]" />
    </AdminDialog>
    <SelectionDetail v-if="selectedLayout" :detail="stockDetail?.record ?? null" @close="stockDetail = null" />
  </AdminPageFrame>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { adminFeedback } from '../../src/components/foundation/feedback/adminFeedback';
import AdminTopNav from '../../src/components/AdminTopNav.vue';
import AdminSideMenu from '../../src/components/AdminSideMenu.vue';
import AdminPageFrame from '../../src/components/foundation/AdminPageFrame.vue';
import AdminConfirmDialog from '../../src/components/foundation/AdminConfirmDialog.vue';
import AdminDialog from '../../src/components/foundation/AdminDialog.vue';
import buttonRegistry from '../../src/components/foundation/actions/button-functions.json';
import SelectionDetail from '../../src/pages/selection-center/components/SelectionDetail.vue';
import type { CenterDetail } from '../../src/services/storeSelectionCenter';
import { isAllProductStatus, sortProductsByCreation } from '../../src/services/productAllView';
import BrowseLayouts from './BrowseLayouts.vue';
import ProductAutocomplete from './ProductAutocomplete.vue';
import BundleEditor from './BundleEditor.vue';
import { variant } from './preview-context';
import { isStockProduct, longNameTable, products, selectedProducts, sampleBundles, summary, unavailableHint, unavailableState, type Bundle, type BundleAction, type BundleBatchAction, type Member, type Product } from './fixtures';
import { stockDetailFixture } from './stockDetailFixture';
import { withStorePrice } from './editor/catalogFilters';
import editorPlans from './editor/plans.json';

const selectedLayout = variant === '01';
const selectedKeys = ref<number[]>([]);
const previewParams = new URLSearchParams(location.search);
const keyword = ref(selectedLayout ? previewParams.get('q') ?? '' : '');
const applied = ref(keyword.value.trim());
const chosenMemberId = ref<string>();
const appliedMemberId = ref<string>();
const page = ref(1);
const pageSize = 10;
const initialPlan = previewParams.get('plan') ?? '01';
const editorPlan = selectedLayout ? editorPlans.find(plan => plan.id === initialPlan)?.id : undefined;
const dragSelection = editorPlan === '01' && previewParams.get('editorRev') !== '1';
const editing = ref<{ bundle?: Bundle; draft?: Member[] } | null>(null);
const initialEditor = selectedLayout ? previewParams.get('editor') : null;
const sourceCatalog = dragSelection && initialEditor === 'sample' ? [...selectedProducts, longNameTable] : selectedLayout ? selectedProducts : products;
const catalog = dragSelection ? sourceCatalog.map(withStorePrice) : sourceCatalog;
const bundles = ref<Bundle[]>(sampleBundles(selectedLayout, catalog));
const orderedBundles = computed(() => selectedLayout ? sortProductsByCreation(bundles.value) : bundles.value);
const availableBundles = computed(() => orderedBundles.value.filter(bundle => isAllProductStatus(bundle.shelf)));
const recycled = computed(() => orderedBundles.value.filter(bundle => bundle.shelf === 'recycle'));
if (initialEditor === 'new') {
  edit();
} else if (initialEditor === 'sample' && editorPlan) {
  const ids = ['812041', '720041', '630012', '630001'];
  const dining = availableBundles.value.find(item => item.id === 8);
  editing.value = { draft: dining?.members.filter(item => ids.includes(item.product.id)) };
} else if (initialEditor) {
  const bundle = availableBundles.value.find(item => String(item.id) === initialEditor);
  if (bundle) edit(bundle);
}
const stockDetail = shallowRef<{ product: Product; record: CenterDetail } | null>(null);
function openDetail(product: Product) {
  if (!isStockProduct(product)) return;
  const record = stockDetailFixture(product);
  if (!record) {
    adminFeedback.warning('该商品已删除，无法查看详情');
    return;
  }
  stockDetail.value = { product, record };
}
const pending = ref<{ kind: BundleBatchAction; targets: Bundle[]; batch: boolean } | null>(null);
const alreadySellingReason = '已处于上架状态，不能重复上架';
const batchResult = shallowRef<{ operation: '上架' | '删除'; successCount: number; alreadySelling: number[] } | null>(null);
const tabOptions = selectedLayout ? [
  { value: 'all', label: '全部' }, { value: 'warehouse', label: '仓库中' },
  { value: 'selling', label: '已上架' }, { value: 'recycle', label: '回收站' },
] : [
  { value: 'all', label: '全部套装' }, { value: 'selling', label: '已启用' },
  { value: 'warehouse', label: '已停用' },
];
const initialTab = previewParams.get('tab');
const status = ref(selectedLayout ? tabOptions.find(tab => tab.value === initialTab)?.value ?? 'all' : 'all');
const tabBundles = computed(() => bundlesForTab(status.value));
const membersById = computed(() => {
  const scope = selectedLayout ? tabBundles.value : availableBundles.value.filter(bundle => bundle.shelf === 'selling');
  const members = new Map<string, { product: Product; matches: Bundle[] }>();
  for (const bundle of scope) {
    for (const { product } of bundle.members) {
      let hit = members.get(product.id);
      if (!hit) {
        hit = { product, matches: [] };
        members.set(product.id, hit);
      }
      if (hit.matches[hit.matches.length - 1] !== bundle) hit.matches.push(bundle);
    }
  }
  return members;
});
const searchProducts = computed(() => selectedLayout
  ? [...membersById.value.values()]
  : catalog.filter(product => !unavailableState(product)).map(product =>
    membersById.value.get(product.id) ?? { product, matches: [] }));
const memberSuggestions = computed(() => {
  const term = keyword.value.trim();
  return term ? searchProducts.value.filter(({ product }) => matchesTerm(product, term)).map(hit => hit.product) : [];
});
const searchingCatalog = computed(() => Boolean(applied.value) && status.value !== 'recycle');
function bundlesForTab(value: string) {
  if (value === 'all') return availableBundles.value;
  return orderedBundles.value.filter(bundle => bundle.shelf === value);
}
const tabs = computed(() => tabOptions.map(({ value, label }) => ({
  value, label: label + '（' + bundlesForTab(value).length + '）',
})));
function matchesTerm(product: Product, term: string) {
  return product.name.includes(term) || product.id.includes(term);
}
function matchesQuery(product: Product) {
  return appliedMemberId.value ? product.id === appliedMemberId.value : matchesTerm(product, applied.value);
}
const hits = computed(() => {
  if (!applied.value) return [];
  if (appliedMemberId.value) {
    const hit = membersById.value.get(appliedMemberId.value);
    return hit ? [hit] : [];
  }
  return searchProducts.value.filter(({ product }) => matchesTerm(product, applied.value));
});
const filtered = computed(() => {
  if (status.value !== 'recycle' || !applied.value) return tabBundles.value;
  const matchedBundles = new Set(hits.value.flatMap(hit => hit.matches));
  return tabBundles.value.filter(bundle => matchedBundles.has(bundle));
});
const count = computed(() => searchingCatalog.value ? hits.value.length : filtered.value.length);
const pageStart = computed(() => (page.value - 1) * pageSize);
const pageBundles = computed(() => filtered.value.slice(pageStart.value, pageStart.value + pageSize));
const pageHits = computed(() => hits.value.slice(pageStart.value, pageStart.value + pageSize));
const pendingFunction = computed(() => {
  const kind = pending.value?.kind ?? 'delete';
  if (!selectedLayout && kind === 'shelf') return 'enable';
  if (!selectedLayout && kind === 'off-shelf') return 'disable';
  return kind;
});
const registeredLabel = computed(() => buttonRegistry.functions[pendingFunction.value].label);
const pendingLabel = computed(() => (pending.value?.batch ? '批量' : '') + registeredLabel.value);
const batchConfirmationMessages: Partial<Record<BundleBatchAction, string>> = {
  shelf: '是否批量上架所选组合套装？',
  'off-shelf': '是否批量下架所选组合套装？',
  delete: '是否批量删除所选组合套装？删除成功的组合套装将进入回收站。',
};
const bundleConfirmation = computed(() => {
  const selection = pending.value;
  if (!selectedLayout || !selection) return null;
  const batchMessage = batchConfirmationMessages[selection.kind];
  if (!batchMessage) return null;
  const { targets, batch } = selection;
  const title = '是否' + pendingLabel.value + '组合套装？';
  return {
    title,
    message: batch ? batchMessage : title,
    members: batch ? null : targets[0].members.map(member => ({ ...member, hint: unavailableHint(member.product) })),
  };
});
const description = computed(() => {
  if (!pending.value) return '';
  const { kind, targets, batch } = pending.value;
  if (kind === 'clear-recycle') return '回收站内全部 ' + targets.length + ' 套将被彻底删除，无法恢复。';
  const subject = batch ? '选中的 ' + targets.length + ' 套' : '这套搭配（' + summary(targets[0].members) + '）';
  if (kind === 'purge') return subject + '将被彻底删除，无法恢复。';
  if (kind === 'restore-stock') return '将' + subject + '放回仓库。';
  return '是否' + pendingLabel.value + subject + '？';
});
watch([page, status, applied, appliedMemberId], () => { selectedKeys.value = []; }, { flush: 'sync' });
watch(count, value => { page.value = Math.min(page.value, Math.max(1, Math.ceil(value / pageSize))); });

function setStatus(value: string) { status.value = value; page.value = 1; }
function typeKeyword(value: string) {
  keyword.value = value;
  chosenMemberId.value = undefined;
}
function chooseMember(product: Product) {
  keyword.value = product.name;
  chosenMemberId.value = product.id;
}
function search() {
  applied.value = keyword.value.trim();
  appliedMemberId.value = chosenMemberId.value;
  page.value = 1;
}
function reset() { typeKeyword(''); search(); }
function edit(bundle?: Bundle) { editing.value = { bundle }; }
function handle(kind: BundleAction, bundle: Bundle) {
  if (kind === 'edit') edit(bundle);
  else pending.value = { kind, targets: [bundle], batch: false };
}
function handleBulk(kind: BundleBatchAction) {
  const targets = kind === 'clear-recycle' ? [...recycled.value]
    : bundlesForTab(status.value).filter(bundle => selectedKeys.value.includes(bundle.id));
  if (targets.length) pending.value = { kind, targets, batch: kind !== 'clear-recycle' };
}
function bundleTarget(id: number) {
  return (selectedLayout ? '组合套装 ID ' : '套装 ID ') + id;
}
function save(members: Member[]) {
  if (!editing.value) return;
  const original = editing.value.bundle;
  const id = original?.id ?? (Math.max(0, ...bundles.value.map(bundle => bundle.id)) + 1);
  if (original) original.members = members;
  else {
    bundles.value.unshift({ id, createdAt: new Date().toISOString(), members, shelf: selectedLayout ? 'warehouse' : 'selling' });
    status.value = 'all';
    reset();
  }
  editing.value = null;
  adminFeedback.actionSuccess({ action: original ? '修改' : '新增', target: bundleTarget(id) });
}
function applyAction() {
  if (!pending.value) return;
  const { kind, targets, batch } = pending.value;
  const action = pendingLabel.value;
  const ids = new Set(targets.map(bundle => bundle.id));
  if (batch && (kind === 'shelf' || kind === 'delete')) {
    const alreadySelling = kind === 'shelf' ? targets.filter(bundle => bundle.shelf === 'selling').map(bundle => bundle.id) : [];
    batchResult.value = { operation: kind === 'shelf' ? '上架' : '删除', successCount: targets.length - alreadySelling.length, alreadySelling };
  }
  if (kind === 'purge' || kind === 'clear-recycle') {
    bundles.value = bundles.value.filter(bundle => bundle.shelf !== 'recycle' || !ids.has(bundle.id));
  } else if (kind === 'delete' && !selectedLayout) {
    bundles.value = bundles.value.filter(bundle => !ids.has(bundle.id));
  } else {
    const destination = kind === 'shelf' ? 'selling' : kind === 'delete' ? 'recycle' : 'warehouse';
    for (const bundle of targets) {
      if (bundle.shelf !== destination) bundle.shelf = destination;
    }
  }
  selectedKeys.value = selectedKeys.value.filter(id => !ids.has(id));
  pending.value = null;
  if (batchResult.value?.alreadySelling.length) {
    if (batchResult.value.successCount === 0) adminFeedback.actionError({ action, fallback: alreadySellingReason });
    else adminFeedback.warning('部分套装未上架，请查看批量上架结果');
    return;
  }
  if (kind === 'clear-recycle') {
    adminFeedback.actionSuccess({ action: '清空', target: '回收站' });
    return;
  }
  const target = batch ? targets.length + ' 套组合套装' : bundleTarget(targets[0].id);
  adminFeedback.actionSuccess({ action, target });
}
</script>
