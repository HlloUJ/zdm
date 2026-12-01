<template>
  <ListFrame
    :keyword="keyword"
    :active-tab="activeTab"
    :tabs="tabs"
    :table-props="tableProps"
    :recycle="recycle"
    :recycle-count="recycleCount"
    :selected-count="selectedKeys.length"
    @select="(keys) => $emit('select', keys)"
    @bulk="(kind) => $emit('bulk', kind)"
    @update:keyword="(value) => $emit('update:keyword', value)"
    @tab="(value) => $emit('tab', value)"
    @search="$emit('search')"
    @reset="$emit('reset')"
    @create="$emit('create')"
  >
    <template v-if="$slots['filter-keyword']" #filter-keyword><slot name="filter-keyword" /></template>
    <template #selectTitle>
      <t-checkbox
        aria-label="全选本页套装"
        :checked="pageBundleIds.length > 0 && selectedOnPage === pageBundleIds.length"
        :indeterminate="selectedOnPage > 0 && selectedOnPage < pageBundleIds.length"
        :disabled="!pageBundleIds.length"
        @change="selectBundles(pageBundleIds, $event)"
      />
    </template>
    <template #select="{ row }">
      <t-checkbox
        v-if="row.bundle"
        :aria-label="'选择套装 ' + row.bundle.id"
        :checked="selectedKeys.includes(row.bundle.id)"
        @change="selectBundles([row.bundle.id], $event)"
      />
    </template>
    <template #members="{ row }">
      <header v-if="row.hit" class="bh-hit-summary">
        <MemberLine
          :member="{ product: row.hit.product, quantity: 1 }"
          :show-quantity="false"
          priced
          show-sold-out
          meta="both"
          @detail="$emit('detail', $event)"
        />
        <span class="bh-muted">{{ row.hit.matches.length }} 套关联</span>
      </header>
      <div v-else class="bh-members-row bh-priced-grid">
        <MemberLine
          v-for="member in displayMembers(row.bundle)"
          :key="member.product.id"
          :member="member"
          priced
          show-sold-out
          :highlighted="member.product.id === row.hitProductId || matchesRecycleSearch?.(member.product)"
          @detail="$emit('detail', $event)"
        />
      </div>
    </template>
    <template #price="{ row }"><BundlePrice :members="row.bundle.members" /></template>
    <template #shelf="{ row }"><ProductListStatusTag :status="row.bundle.shelf" /></template>
    <template #createdAt="{ row }">
      <time class="bh-created-at" :datetime="row.bundle.createdAt">{{
        formatProductDateTime(row.bundle.createdAt)
      }}</time>
    </template>
    <template #actions="{ row }"><RowActions :bundle="row.bundle" direct @action="act" /></template>
  </ListFrame>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { TableProps } from 'tdesign-vue-next';
import type { ListTab } from '@/components/foundation/official/types';
import ProductListStatusTag from '@/components/ProductListStatusTag.vue';
import { formatProductDateTime } from '@/utils/formatProductDateTime';
import { kinds, type Bundle, type BundleAction, type BundleBatchAction, type Product } from './bundleModel';
import BundlePrice from './BundlePrice.vue';
import ListFrame from './ListFrame.vue';
import MemberLine from './MemberLine.vue';
import RowActions from './RowActions.vue';

const props = defineProps<{
  keyword: string;
  activeTab: string;
  tabs: ListTab[];
  searchActive: boolean;
  hits: { product: Product; matches: Bundle[] }[];
  bundles: Bundle[];
  selectedKeys: number[];
  recycleCount: number;
  matchesRecycleSearch?: (product: Product) => boolean;
}>();
const emit = defineEmits<{
  'update:keyword': [value: string];
  tab: [value: string];
  search: [];
  reset: [];
  create: [];
  action: [value: BundleAction, bundle: Bundle];
  select: [keys: number[]];
  bulk: [action: BundleBatchAction];
  detail: [product: Product];
}>();
const act = (value: BundleAction, bundle: Bundle) => emit('action', value, bundle);
const showShelf = computed(() => props.activeTab === 'all');
const pageBundleIds = computed(() => {
  const visible = props.searchActive ? props.hits.flatMap((hit) => hit.matches) : props.bundles;
  return [...new Set(visible.map((bundle) => bundle.id))];
});
const selectedOnPage = computed(() => pageBundleIds.value.filter((id) => props.selectedKeys.includes(id)).length);
function selectBundles(ids: number[], checked: boolean) {
  const selected = new Set(props.selectedKeys);
  for (const id of ids) {
    if (checked) selected.add(id);
    else selected.delete(id);
  }
  emit('select', [...selected]);
}
const searchRows = computed(() =>
  props.hits.flatMap((hit) => {
    const key = 'product-' + hit.product.id;
    const bundles = hit.matches.map((bundle) => ({
      key: key + '-bundle-' + bundle.id,
      bundle,
      hitProductId: hit.product.id,
    }));
    return [{ key, hit }, ...bundles];
  }),
);
const recycle = computed(() => props.activeTab === 'recycle');
function displayMembers(bundle: Bundle) {
  return kinds.flatMap((kind) => bundle.members.filter((member) => member.product.kind === kind));
}
const tableProps = computed<TableProps>(() => {
  const columns = [
    { colKey: 'select', title: 'selectTitle', width: 48, align: 'center' as const },
    { colKey: 'members', title: '套装成员 / 默认数量', minWidth: 345 },
    { colKey: 'price', title: '组合参考价', width: showShelf.value ? 148 : 192 },
    ...(showShelf.value ? [{ colKey: 'shelf', title: '状态', width: 80 }] : []),
    { colKey: 'createdAt', title: '创建时间', width: 156 },
    { colKey: 'actions', title: '操作', width: 140 },
  ];
  return {
    rowKey: 'key',
    data: props.searchActive ? searchRows.value : props.bundles.map((bundle) => ({ key: bundle.id, bundle })),
    columns,
    hover: true,
    verticalAlign: 'middle',
    empty: props.searchActive ? '暂无商品' : '暂无组合套装',
    tableLayout: 'fixed',
    rowspanAndColspan: ({ row, col }) => (row.hit && col.colKey === 'members' ? { colspan: columns.length - 1 } : {}),
    rowAttributes: ({ row }) => ({ 'data-bundle': row.bundle?.id }),
  };
});
</script>
