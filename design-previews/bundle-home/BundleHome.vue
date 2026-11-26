<template>
  <AdminPageFrame>
    <div class="admin-layout">
      <AdminTopNav inert />
      <div class="admin-shell">
        <AdminSideMenu inert />
        <main class="page" :data-layout="variant" aria-label="组合套装">
          <div class="bh-panel">
            <BrowseLayouts v-model:keyword="keyword" :variant="variant" :active-tab="status"
              :tabs="applied ? [] : tabs" :search-active="Boolean(applied)"
              :hits="pageHits" :all-bundles="availableBundles" :bundles="pageBundles"
              @tab="setStatus" @search="search" @reset="reset" @create="edit()" @action="handle" />
            <footer v-if="count" class="bh-pagination">
              <t-pagination v-model:current="page" :page-size="pageSize" :total="count"
                :total-content="'共 ' + count + (applied ? ' 款商品' : ' 套')"
                :show-page-size="false" :show-jumper="false" />
            </footer>
          </div>
        </main>
      </div>
    </div>
    <BundleEditor v-if="editing" :original="editing.bundle" :bundles="availableBundles" :catalog="catalog" :priced="selectedLayout"
      @cancel="editing = null" @save="save" />
    <AdminConfirmDialog v-if="pending" :visible="true" :action="pendingLabel" object-type="套装"
      :object-name="summary(pending.bundle.members)" :function="pendingFunction"
      :description="'是否' + pendingLabel + '这套搭配？' + summary(pending.bundle.members)"
      @confirm="applyAction" @update:visible="value => { if (!value) pending = null }" />
  </AdminPageFrame>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { MessagePlugin } from 'tdesign-vue-next';
import AdminTopNav from '../../src/components/AdminTopNav.vue';
import AdminSideMenu from '../../src/components/AdminSideMenu.vue';
import AdminPageFrame from '../../src/components/foundation/AdminPageFrame.vue';
import AdminConfirmDialog from '../../src/components/foundation/AdminConfirmDialog.vue';
import BrowseLayouts from './BrowseLayouts.vue';
import BundleEditor from './BundleEditor.vue';
import { variant } from './preview-context';
import { products, selectedProducts, sampleBundles, summary, type Bundle, type Member } from './fixtures';

const selectedLayout = variant === '01';
const catalog = selectedLayout ? selectedProducts : products;
const bundles = ref<Bundle[]>(sampleBundles(selectedLayout));
const availableBundles = computed(() => bundles.value.filter(bundle => bundle.shelf !== 'recycle'));
const keyword = ref('');
const applied = ref('');
const status = ref('all');
const page = ref(1);
const pageSize = 10;
const editing = ref<{ bundle?: Bundle } | null>(null);
const pending = ref<{ kind: 'toggle' | 'delete'; bundle: Bundle } | null>(null);
const tabs = computed(() => {
  if (selectedLayout) return [
    { value: 'all', label: '全部' }, { value: 'warehouse', label: '仓库中' },
    { value: 'selling', label: '已上架' }, { value: 'recycle', label: '回收站' },
  ];
  const enabled = bundles.value.filter(bundle => bundle.enabled).length;
  return [
    { value: 'all', label: '全部套装（' + bundles.value.length + '）' },
    { value: 'enabled', label: '已启用（' + enabled + '）' },
    { value: 'disabled', label: '已停用（' + (bundles.value.length - enabled) + '）' },
  ];
});
const filtered = computed(() => {
  if (status.value === 'all') return availableBundles.value;
  if (selectedLayout) return bundles.value.filter(bundle => bundle.shelf === status.value);
  return bundles.value.filter(bundle => (status.value === 'enabled') === bundle.enabled);
});
// This fixture models the store's currently searchable catalog. Historical member records stay in bundle details.
const searchable = catalog.filter(product => !product.unavailable);
const hits = computed(() => searchable.filter(product => product.name.includes(applied.value) || product.id.includes(applied.value)));
const count = computed(() => applied.value ? hits.value.length : filtered.value.length);
const pageStart = computed(() => (page.value - 1) * pageSize);
const pageBundles = computed(() => filtered.value.slice(pageStart.value, pageStart.value + pageSize));
const pageHits = computed(() => hits.value.slice(pageStart.value, pageStart.value + pageSize));
const pendingLabel = computed(() => pending.value?.kind === 'delete' ? '删除' : pending.value?.bundle.enabled ? '停用' : '启用');
const pendingFunction = computed(() => pending.value?.kind === 'delete' ? 'delete' : pending.value?.bundle.enabled ? 'disable' : 'enable');

function setStatus(value: string) { status.value = value; page.value = 1; }
function search() { applied.value = keyword.value.trim(); page.value = 1; }
function reset() { keyword.value = ''; applied.value = ''; page.value = 1; }
function edit(bundle?: Bundle) { editing.value = { bundle }; }
function handle(kind: 'edit' | 'toggle' | 'delete', bundle: Bundle) {
  if (kind === 'edit') edit(bundle);
  else pending.value = { kind, bundle };
}
function save(members: Member[]) {
  const original = editing.value?.bundle;
  if (original) original.members = members;
  else {
    const id = Math.max(0, ...bundles.value.map(bundle => bundle.id)) + 1;
    bundles.value.unshift({ id, enabled: true, members, shelf: selectedLayout ? 'warehouse' : undefined });
    status.value = 'all';
    reset();
  }
  editing.value = null;
  MessagePlugin.success('已在预览中保存');
}
function applyAction() {
  if (!pending.value) return;
  const { kind, bundle } = pending.value;
  if (kind === 'delete' && selectedLayout) bundle.shelf = 'recycle';
  else if (kind === 'delete') bundles.value = bundles.value.filter(item => item.id !== bundle.id);
  else bundle.enabled = !bundle.enabled;
  page.value = Math.min(page.value, Math.max(1, Math.ceil(count.value / pageSize)));
  pending.value = null;
  MessagePlugin.success('已更新预览');
}
</script>
