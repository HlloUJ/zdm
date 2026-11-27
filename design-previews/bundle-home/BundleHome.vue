<template>
  <AdminPageFrame>
    <div class="admin-layout">
      <AdminTopNav inert />
      <div class="admin-shell">
        <AdminSideMenu inert />
        <main class="page" :data-layout="variant" aria-label="组合套装">
          <div class="bh-panel">
            <BrowseLayouts v-model:keyword="keyword" :variant="variant" :active-tab="status"
              :tabs="tabs" :search-active="searchingCatalog"
              :hits="pageHits" :search-bundles="searchBundles" :bundles="searchingCatalog ? [] : pageBundles"
              :matches-recycle-search="status === 'recycle' && applied ? matchesQuery : undefined"
              :recycle-count="recycled.length" :selected-keys="selectedKeys" @select="keys => selectedKeys = keys"
              @tab="setStatus" @search="search" @reset="reset" @create="edit()" @action="handle" @bulk="handleBulk" @detail="openDetail" />
            <footer v-if="selectedLayout || count" class="bh-pagination">
              <t-pagination v-model:current="page" :page-size="pageSize" :total="count"
                :total-content="'共 ' + count + (searchingCatalog ? ' 款商品' : ' 套')"
                :show-page-size="false" :show-jumper="false" />
            </footer>
          </div>
        </main>
      </div>
    </div>
    <BundleEditor v-if="editing" :original="editing.bundle" :draft="editing.draft" :plan="editorPlan" :drag-selection="dragSelection"
      :bundles="availableBundles" :catalog="catalog" :priced="selectedLayout"
      :visible="!stockDetail" @cancel="editing = null" @save="save" @detail="openDetail" />
    <AdminConfirmDialog v-if="pending" :visible="!stockDetail" :action="registeredLabel" object-type="套装"
      :function="pendingFunction" :title="singleConfirmation?.title ?? '是否' + pendingLabel" :batch="pending.batch"
      @confirm="applyAction" @update:visible="value => { if (!value) pending = null }">
      <template v-if="singleConfirmation">
        <p class="bh-confirm-message">{{ singleConfirmation.message }}</p>
        <ul class="bh-confirm-members" aria-label="套装商品清单">
          <li v-for="{ product, quantity, hint } in singleConfirmation.members" :key="product.id">
            <button v-if="isStockProduct(product)" type="button" class="bh-detail-link" :class="{ 'bh-inactive-name': !!hint }"
              :title="hint" @click="openDetail(product)">{{ product.name }}</button>
            <span v-else :class="{ 'bh-inactive-name': !!hint }" :title="hint">{{ product.name }}</span>
            <span class="bh-quantity">×{{ quantity }}</span>
          </li>
        </ul>
      </template>
      <template v-else>{{ description }}</template>
    </AdminConfirmDialog>
    <SelectionDetail v-if="selectedLayout" :detail="stockDetail" @close="stockDetail = null" />
  </AdminPageFrame>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import AdminTopNav from '../../src/components/AdminTopNav.vue';
import AdminSideMenu from '../../src/components/AdminSideMenu.vue';
import AdminPageFrame from '../../src/components/foundation/AdminPageFrame.vue';
import AdminConfirmDialog from '../../src/components/foundation/AdminConfirmDialog.vue';
import buttonRegistry from '../../src/components/foundation/actions/button-functions.json';
import SelectionDetail from '../../src/pages/selection-center/components/SelectionDetail.vue';
import type { CenterDetail } from '../../src/services/storeSelectionCenter';
import { isAllProductStatus } from '../../src/services/productAllView';
import BrowseLayouts from './BrowseLayouts.vue';
import BundleEditor from './BundleEditor.vue';
import { variant } from './preview-context';
import { isStockProduct, products, selectedProducts, sampleBundles, summary, unavailableHint, unavailableState, type Bundle, type BundleAction, type Member, type Product, type RecycleAction } from './fixtures';
import { stockDetailFixture } from './stockDetailFixture';
import editorPlans from './editor/plans.json';

const selectedLayout = variant === '01';
const catalog = selectedLayout ? selectedProducts : products;
const bundles = ref<Bundle[]>(sampleBundles(selectedLayout));
const availableBundles = computed(() => bundles.value.filter(bundle => isAllProductStatus(bundle.shelf)));
const recycled = computed(() => bundles.value.filter(bundle => bundle.shelf === 'recycle'));
const selectedKeys = ref<number[]>([]);
const previewParams = new URLSearchParams(location.search);
const keyword = ref(selectedLayout ? previewParams.get('q') ?? '' : '');
const applied = ref(keyword.value.trim());
const page = ref(1);
const pageSize = 10;
const initialPlan = previewParams.get('plan') ?? '01';
const editorPlan = selectedLayout ? editorPlans.find(plan => plan.id === initialPlan)?.id : undefined;
const dragSelection = editorPlan === '01' && previewParams.get('editorRev') !== '1';
const editing = ref<{ bundle?: Bundle; draft?: Member[] } | null>(null);
const initialEditor = selectedLayout ? previewParams.get('editor') : null;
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
const stockDetail = shallowRef<CenterDetail | null>(null);
function openDetail(product: Product) {
  if (!isStockProduct(product)) return;
  const record = stockDetailFixture(product);
  if (!record) {
    MessagePlugin.warning('该商品已删除，无法查看详情');
    return;
  }
  stockDetail.value = record;
}
type Change = Exclude<BundleAction, 'edit'> | 'clear-recycle';
const pending = ref<{ kind: Change; targets: Bundle[]; batch: boolean } | null>(null);
const tabOptions = selectedLayout ? [
  { value: 'all', label: '全部' }, { value: 'warehouse', label: '仓库中' },
  { value: 'selling', label: '已上架' }, { value: 'recycle', label: '回收站' },
] : [
  { value: 'all', label: '全部套装' }, { value: 'selling', label: '已启用' },
  { value: 'warehouse', label: '已停用' },
];
const initialTab = previewParams.get('tab');
const status = ref(selectedLayout ? tabOptions.find(tab => tab.value === initialTab)?.value ?? 'all' : 'all');
const allShelves = computed(() => selectedLayout && status.value === 'all');
const searchBundles = computed(() => selectedLayout
  ? bundlesForTab(status.value) : availableBundles.value.filter(bundle => bundle.shelf === 'selling'));
const searchingCatalog = computed(() => Boolean(applied.value) && status.value !== 'recycle');
function bundlesForTab(value: string) {
  if (value === 'all') return availableBundles.value;
  return bundles.value.filter(bundle => bundle.shelf === value);
}
const tabs = computed(() => tabOptions.map(({ value, label }) => ({
  value, label: label + '（' + bundlesForTab(value).length + '）',
})));
function matchesQuery(product: Product) {
  return product.name.includes(applied.value) || product.id.includes(applied.value);
}
const filtered = computed(() => {
  const rows = bundlesForTab(status.value);
  if (status.value !== 'recycle' || !applied.value) return rows;
  return rows.filter(bundle => bundle.members.some(({ product }) => matchesQuery(product)));
});
// This fixture models the store's currently searchable catalog. Historical member records stay in bundle details.
const searchable = catalog.filter(product => !unavailableState(product));
const hits = computed(() => searchable.filter(product => {
  if (!matchesQuery(product)) return false;
  if (!allShelves.value) return true;
  if (product.kind === '服务') {
    return searchBundles.value.some(bundle => bundle.members.some(member => member.product.id === product.id));
  }
  return product.sourceStatus === '仓库中' || product.sourceStatus === '已上架';
}));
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
const bundlePrompts: Partial<Record<Change, string>> = {
  shelf: '上架后，该组合套装将移至「已上架」。',
  'off-shelf': '下架后，该组合套装将移至「仓库中」，可再次上架。',
  delete: '删除后，该组合套装将移至「回收站」，可从回收站放回仓库。',
};
const singleConfirmation = computed(() => {
  const selection = pending.value;
  if (!selectedLayout || !selection || selection.batch) return null;
  const message = bundlePrompts[selection.kind];
  if (!message) return null;
  return {
    title: '是否' + registeredLabel.value + '该组合套装？',
    message,
    members: selection.targets[0].members.map(member => ({ ...member, hint: unavailableHint(member.product) })),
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
watch([page, status, applied], () => { selectedKeys.value = []; }, { flush: 'sync' });

function setStatus(value: string) { status.value = value; page.value = 1; }
function search() { applied.value = keyword.value.trim(); page.value = 1; }
function reset() { keyword.value = ''; applied.value = ''; page.value = 1; }
function edit(bundle?: Bundle) { editing.value = { bundle }; }
function handle(kind: BundleAction, bundle: Bundle) {
  if (kind === 'edit') edit(bundle);
  else pending.value = { kind, targets: [bundle], batch: false };
}
function handleBulk(kind: RecycleAction) {
  const targets = kind === 'clear-recycle' ? [...recycled.value]
    : recycled.value.filter(bundle => selectedKeys.value.includes(bundle.id));
  if (targets.length) pending.value = { kind, targets, batch: kind !== 'clear-recycle' };
}
function save(members: Member[]) {
  const original = editing.value?.bundle;
  if (original) original.members = members;
  else {
    const id = Math.max(0, ...bundles.value.map(bundle => bundle.id)) + 1;
    bundles.value.unshift({ id, members, shelf: selectedLayout ? 'warehouse' : 'selling' });
    status.value = 'all';
    reset();
  }
  editing.value = null;
  MessagePlugin.success('已在预览中保存');
}
function applyAction() {
  if (!pending.value) return;
  const { kind, targets } = pending.value;
  const ids = new Set(targets.map(bundle => bundle.id));
  if (kind === 'purge' || kind === 'clear-recycle') {
    bundles.value = bundles.value.filter(bundle => bundle.shelf !== 'recycle' || !ids.has(bundle.id));
  } else if (kind === 'delete' && !selectedLayout) {
    bundles.value = bundles.value.filter(bundle => !ids.has(bundle.id));
  } else {
    const destination = kind === 'shelf' ? 'selling' : kind === 'delete' ? 'recycle' : 'warehouse';
    for (const bundle of targets) bundle.shelf = destination;
  }
  selectedKeys.value = selectedKeys.value.filter(id => !ids.has(id));
  page.value = Math.min(page.value, Math.max(1, Math.ceil(count.value / pageSize)));
  pending.value = null;
  MessagePlugin.success('已更新预览');
}
</script>
