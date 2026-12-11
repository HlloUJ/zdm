<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page" data-layout="01" aria-label="组合套装管理">
        <div class="bh-panel">
          <BrowseLayouts
            :keyword="keyword"
            :tabs="tabs"
            :active-tab="tab"
            :recycle-count="counts.recycle"
            :bundles="result?.bundles ?? []"
            :hits="result?.hits ?? []"
            :search-active="grouped"
            :selected-keys="selected"
            :matches-recycle-search="tab === 'recycle' && applied ? matches : undefined"
            @update:keyword="input"
            @select="selected = $event"
            @search="search"
            @reset="reset"
            @tab="switchTab"
            @create="edit()"
            @action="action"
            @bulk="bulk"
            @detail="openDetail"
          >
            <template #filter-keyword>
              <ProductAutocomplete
                :keyword="keyword"
                :matches="suggestions"
                @input="input"
                @choose="choose"
                @enter="search"
              />
            </template>
          </BrowseLayouts>
          <t-alert v-if="listError" theme="error" :message="listError"
            ><template #operation><t-link @click="refresh">重试</t-link></template></t-alert
          >
          <AdminPagination v-model:current="page" v-model:page-size="pageSize" :total="result?.total ?? 0" />
        </div>
      </main>
    </div>
    <Transition name="ds-editor" @after-leave="finishEditorClose">
      <div
        v-if="editing"
        v-show="!editorClosing"
        class="bh-editor-layer"
        :inert="!!detail || editorClosing"
        ref="editorLayer"
      >
        <BundleEditor
          ref="editor"
          :key="editing.session"
          :context="editing.context"
          :original="editing.original"
          :trees="editing.trees"
          :catalog="editing.products"
          :attach="() => editorLayer!"
          :close-on-esc-keydown="!detail && !editorClosing"
          @saved="saved"
          @cancel="cancelEditor"
          @detail="openDetail"
        />
      </div>
    </Transition>
    <SelectionDetail
      :detail="detail?.record ?? null"
      :pending-store-spec-ids="detail?.pendingSpecIds"
      preserve-sku-order
      @close="detail = null"
    >
      <template #sku-price="{ value }">
        <span :class="{ 'bh-warning-text': value == null }">{{ detailSkuPrice(value) }}</span>
      </template>
      <template v-if="detail" #summary>
        <div class="product-name">
          <t-tag v-if="detail.product.sourceStatus === '已售完'" theme="warning" size="small">已售完</t-tag>
          {{ detail.product.name }}
        </div>
        <div class="detail-price-row">
          <div class="price">{{ money(detail.product.price) }}</div>
          <t-button
            v-if="editing && editor"
            theme="primary"
            :disabled="editor.selected.has(detail.product.id) || !detail.canAdd"
            @click="editor.add(detail.product)"
            >{{ editor.selected.has(detail.product.id) ? '已添加到组合' : '添加到组合' }}</t-button
          >
        </div>
      </template>
    </SelectionDetail>
    <AdminConfirmDialog
      v-if="pending"
      visible
      :action="label"
      object-type="组合套装"
      :function="pending.kind"
      :batch="pending.batch"
      :title="'是否' + (pending.batch ? '批量' : '') + label + '组合套装？'"
      :confirm-btn="{ loading: working }"
      @confirm="apply"
      @update:visible="
        (v) => {
          if (!v && !working) pending = null;
        }
      "
    >
      <p class="bh-confirm-message">{{ confirmation }}</p>
      <ul v-if="!pending.batch && pending.bundles.length === 1" class="bh-confirm-members">
        <li v-for="m in pending.bundles[0].members" :key="m.product.id">
          <span>{{ m.product.name }}</span
          ><span>×{{ m.quantity }}</span>
        </li>
      </ul>
    </AdminConfirmDialog>
    <AdminDialog
      v-if="receipt"
      visible
      :header="'批量' + receipt.label + '结果'"
      confirm-function="close"
      :cancel-btn="null"
      :confirmation="{ kind: 'acknowledgement', action: 'productBatchShelfResult' }"
      @confirm="receipt = null"
      @close="receipt = null"
      @update:visible="
        (v) => {
          if (!v) receipt = null;
        }
      "
    >
      <p>成功 {{ receipt.successCount }} 套，失败 {{ receipt.failures.length }} 套。</p>
      <t-table
        row-key="id"
        :columns="[
          { colKey: 'id', title: '套装 ID' },
          { colKey: 'reason', title: '失败原因' },
        ]"
        :data="receipt.failures"
      />
    </AdminDialog>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef, watch, onBeforeUnmount, nextTick } from 'vue';
import AdminTopNav from '@/components/AdminTopNav.vue';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import { AdminConfirmDialog, AdminDialog, AdminPagination } from '@/components/foundation';
import { getLoginUser } from '@/services/auth';
import { adminFeedback } from '@/components/foundation/feedback/adminFeedback';
import registry from '@/components/foundation/actions/button-functions.json';
import { getSafeErrorMessage } from '@/components/foundation/feedback/adminFeedback';
import { categoryTree, type CategoryNode } from '@/services/storeSelectionCenter';
import SelectionDetail from '@/pages/selection-center/components/SelectionDetail.vue';
import { bundleProductDetail } from './productDetailModel';
import BrowseLayouts from './BrowseLayouts.vue';
import ProductAutocomplete from './ProductAutocomplete.vue';
import BundleEditor from './BundleEditor.vue';
import {
  money,
  type Product,
  type Bundle,
  type BundleAction,
  type BundleBatchAction,
} from './bundleModel';
import { getPage, suggest, getCatalog, getProductDetail, actOnBundles, type Results, type Tab } from './api';
import './layout.css';

const names: Record<Tab, string> = { all: '全部', warehouse: '仓库中', selling: '已上架', recycle: '回收站' };
const tab = ref<Tab>('all'),
  page = ref(1),
  pageSize = ref(10),
  keyword = ref(''),
  chosen = ref(''),
  applied = ref(''),
  exact = ref('');
const result = shallowRef<Results>(),
  context = ref(''),
  selected = ref<number[]>([]),
  suggestions = shallowRef<Product[]>([]);
const listError = ref(''),
  working = ref(false);
const counts = computed(() => result.value?.counts ?? { all: 0, warehouse: 0, selling: 0, recycle: 0 });
const tabs = computed(() =>
  (Object.keys(names) as Tab[]).map((value) => ({ value, label: names[value] + '（' + counts.value[value] + '）' })),
);
const grouped = computed(() => tab.value !== 'recycle' && !!applied.value);
const editor = ref<InstanceType<typeof BundleEditor>>(),
  editorLayer = ref<HTMLElement>();
const editorClosing = ref(false);
const editing = shallowRef<{
  session: number;
  original?: Bundle;
  context: string;
  products: Product[];
  trees: Record<'finished' | 'accessory', CategoryNode[]>;
} | null>(null);
const detail = shallowRef<(ReturnType<typeof bundleProductDetail> & { product: Product; canAdd: boolean }) | null>(null);
const pending = shallowRef<{ kind: BundleBatchAction; batch: boolean; bundles: Bundle[]; context: string } | null>(
  null,
);
const receipt = shallowRef<{ label: string; successCount: number; failures: { id: number; reason: string }[] } | null>(
  null,
);
const label = computed(() => (pending.value ? registry.functions[pending.value.kind].label : ''));
const confirmation = computed(() => {
  if (!pending.value) return '';
  const { kind, batch } = pending.value;
  if (kind === 'clear-recycle') return '是否清空本店组合套装回收站？清空后无法恢复。';
  const text = '是否' + (batch ? '批量' : '') + label.value + (batch ? '所选' : '') + '组合套装？';
  if (kind === 'purge') return text + '彻底删除后无法恢复。';
  return text + (kind === 'delete' && batch ? '删除成功的组合套装将进入回收站。' : '');
});
let listSeq = 0,
  suggestSeq = 0,
  editorSeq = 0,
  detailSeq = 0;
function fail(e: unknown) {
  adminFeedback.error(getSafeErrorMessage(e, '操作失败，请稍后重试'));
}
async function refresh() {
  const seq = ++listSeq;
  listError.value = '';
  try {
    const data = await getPage(tab.value, applied.value, exact.value, page.value, pageSize.value);
    if (seq !== listSeq) return;
    context.value = data.context;
    const last = Math.max(1, Math.ceil(data.page.total / pageSize.value));
    if (page.value > last) {
      page.value = last;
      return;
    }
    result.value = data.page;
  } catch (e) {
    if (seq === listSeq) {
      result.value = undefined;
      listError.value = getSafeErrorMessage(e, '组合套装加载失败');
    }
  }
}
watch(
  [page, pageSize, tab, applied, exact],
  () => {
    selected.value = [];
    result.value = undefined;
    void refresh();
  },
  { immediate: true },
);
function input(value: string) {
  keyword.value = value;
  chosen.value = '';
}
watch([keyword, tab, chosen], async ([term, current, id], _, cleanup) => {
  const seq = ++suggestSeq;
  suggestions.value = [];
  if (!term.trim() || id) return;
  const timer = setTimeout(async () => {
    try {
      const data = await suggest(current, term);
      if (seq === suggestSeq) suggestions.value = data;
    } catch (e) {
      if (seq === suggestSeq) fail(e);
    }
  }, 120);
  cleanup(() => clearTimeout(timer));
});
function choose(p: Product) {
  keyword.value = p.name;
  chosen.value = p.id;
}
function search() {
  const term = keyword.value.trim();
  if (page.value === 1 && applied.value === term && exact.value === chosen.value) void refresh();
  applied.value = term;
  exact.value = chosen.value;
  page.value = 1;
}
function reset() {
  input('');
  search();
}
function switchTab(value: string) {
  if (value in names) {
    tab.value = value as Tab;
    page.value = 1;
  }
}
function matches(p: Product) {
  return exact.value
    ? p.id === exact.value
    : p.name.toLowerCase().includes(applied.value.toLowerCase()) || p.displayId.includes(applied.value);
}
async function edit(original?: Bundle) {
  const seq = ++editorSeq;
  try {
    const c = await getCatalog(!original, original?.id);
    if (seq !== editorSeq) return;
    if (context.value && c.context !== context.value) {
      await refresh();
      return;
    }
    if (original && !c.bundle) throw new Error('组合套装不存在');
    editorClosing.value = false;
    editing.value = {
      session: seq,
      original: c.bundle ?? undefined,
      products: c.products,
      context: c.context,
      trees: { finished: categoryTree(c.categories, 'finished'), accessory: categoryTree(c.categories, 'accessory') },
    };
  } catch (e) {
    if (seq === editorSeq) fail(e);
  }
}
function cancelEditor() {
  if (editing.value?.original) {
    editing.value = null;
  } else if (editing.value) {
    editorClosing.value = true;
  }
}
function finishEditorClose() {
  if (!editorClosing.value) return;
  editing.value = null;
  editorClosing.value = false;
}
async function saved(id: number) {
  if (!editing.value) return;
  const wasEdit = !!editing.value.original;
  if (wasEdit) editing.value = null;
  adminFeedback.actionSuccess({ action: wasEdit ? '修改' : '新增', target: wasEdit ? '组合套装 ID ' + id : '组合套装' });
  if (!wasEdit) {
    input('');
    tab.value = 'all';
    applied.value = '';
    exact.value = '';
    page.value = 1;
  }
  await nextTick();
  await refresh();
}
function action(kind: BundleAction, b: Bundle) {
  if (kind === 'edit') {
    void edit(b);
    return;
  }
  pending.value = { kind, batch: false, bundles: [b], context: context.value };
}
function bulk(kind: BundleBatchAction) {
  const visible = result.value;
  if (!visible) return;
  const unique = new Map(
    [...visible.bundles, ...visible.hits.flatMap((h) => h.matches)]
      .filter((b) => selected.value.includes(b.id))
      .map((b) => [b.id, b]),
  );
  if (kind === 'clear-recycle' || unique.size)
    pending.value = {
      kind,
      batch: kind !== 'clear-recycle',
      bundles: kind === 'clear-recycle' ? [] : [...unique.values()],
      context: context.value,
    };
}
async function apply() {
  const target = pending.value;
  if (!target || working.value) return;
  working.value = true;
  const name = label.value;
  try {
    const r = await actOnBundles(
      target.context,
      target.kind,
      target.bundles.map((b) => b.id),
    );
    pending.value = null;
    selected.value = [];
    if (r.failures.length) {
      if (target.batch) receipt.value = { ...r, label: name };
      if (r.successCount) adminFeedback.warning('部分套装未' + name + '，请查看批量' + name + '结果');
      else adminFeedback.actionError({ action: name, fallback: r.failures[0].reason });
    } else
      adminFeedback.actionSuccess({
        action: (target.batch ? '批量' : '') + name,
        target: target.batch ? r.successCount + ' 套组合套装' : '组合套装',
      });
    await refresh();
  } catch (e) {
    fail(e);
  } finally {
    working.value = false;
  }
}
const detailSkuPrice = (v: number | null) => money(v == null ? null : [v.toFixed(2), v.toFixed(2)]);
function refreshDisplayedProduct(product: Product, canAdd: boolean) {
  const current = result.value;
  const replace = (previous: Product) => previous.id === product.id ? product : previous;
  const updateBundle = (bundle: Bundle) => ({
    ...bundle,
    members: bundle.members.map((member) => ({ ...member, product: replace(member.product) })),
  });
  if (current) {
    result.value = {
      ...current,
      bundles: current.bundles.map(updateBundle),
      hits: current.hits.map((hit) => ({ product: replace(hit.product), matches: hit.matches.map(updateBundle) })),
    };
  }
  if (editing.value) {
    const products = canAdd
      ? editing.value.products.map(replace)
      : editing.value.products.filter((candidate) => candidate.id !== product.id);
    editing.value = { ...editing.value, products };
    editor.value?.refreshProduct(product);
  }
}

async function openDetail(p: Product) {
  if (p.kind === '服务') return;
  const seq = ++detailSeq;
  const openedEditor = editor.value;
  try {
    const type = p.kind === '配件' ? 'accessory' : 'finished';
    const creating = !!editing.value && !editing.value.original;
    const latest = await getProductDetail(type, p.displayId, creating);
    if (seq !== detailSeq || openedEditor !== editor.value || latest.context !== (editing.value?.context ?? context.value)) return;
    refreshDisplayedProduct(latest.product, latest.canAdd);
    detail.value = {
      ...bundleProductDetail(type, latest.product, latest.information),
      product: latest.product,
      canAdd: latest.canAdd,
    };
  } catch (e) {
    if (seq !== detailSeq || openedEditor !== editor.value) return;
    const reason = getSafeErrorMessage(e);
    if (reason === '本门店商品不存在或不可访问' || reason === '来源商品不存在') {
      adminFeedback.warning('该商品已删除，无法查看详情');
      return;
    }
    fail(e);
  }
}
watch(
  () => [getLoginUser().storeId, getLoginUser().tenantId, getLoginUser().identityId],
  () => {
    editorSeq++;
    detailSeq++;
    suggestSeq++;
    listSeq++;
    editorClosing.value = false;
    editing.value = null;
    detail.value = null;
    receipt.value = null;
    pending.value = null;
    result.value = undefined;
    selected.value = [];
    suggestions.value = [];
    context.value = '';
    input('');
    applied.value = '';
    exact.value = '';
    tab.value = 'all';
    page.value = 1;
    void refresh();
  },
);
onBeforeUnmount(() => {
  listSeq++;
  editorSeq++;
  detailSeq++;
  suggestSeq++;
});
</script>
