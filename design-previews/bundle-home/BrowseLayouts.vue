<template>
  <ListFrame :keyword="keyword" :active-tab="activeTab" :tabs="standaloneSearch ? [] : tabs" :table-props="tableProps"
    :recycle="recycle" :recycle-count="recycleCount" :selected-count="selectedKeys.length"
    @select="keys => $emit('select', keys)" @bulk="kind => $emit('bulk', kind)"
    @update:keyword="value => $emit('update:keyword', value)" @tab="value => $emit('tab', value)"
    @search="$emit('search')" @reset="$emit('reset')" @create="$emit('create')">
    <template #members="{ row }">
      <header v-if="row.hit" class="bh-hit-summary">
        <MemberLine :member="{ product: row.hit.product, quantity: 1 }" :show-quantity="false" priced meta="both"
          @detail="$emit('detail', $event)" />
        <span class="bh-muted">{{ row.hit.matches.length }} 套关联</span>
      </header>
      <div v-else-if="row.noMatches" class="bh-relation-empty bh-muted">暂无关联套装</div>
      <div v-else class="bh-members-row" :class="{ 'bh-priced-grid': selectedLayout }">
        <MemberLine v-for="member in displayMembers(row.bundle)" :key="member.product.id" :member="member" :priced="selectedLayout"
          :highlighted="member.product.id === row.hitProductId || matchesRecycleSearch?.(member.product)"
          @detail="$emit('detail', $event)" />
      </div>
    </template>
    <template v-for="kind in kinds" #[columnKey(kind)]="{ row }">
      <div v-if="byKind(row.bundle, kind).length" class="bh-matrix-cell">
        <MemberLine v-for="member in byKind(row.bundle, kind)" :key="member.product.id" :member="member" mode="small" meta="none" />
      </div>
      <span v-else class="bh-dash" :aria-label="'无' + kind">—</span>
    </template>
    <template #product="{ row }"><MemberLine :member="row.member" mode="small" meta="id" :show-quantity="false" /></template>
    <template #kind="{ row }">{{ row.member.product.kind }}</template>
    <template #quantity="{ row }"><span class="bh-figure">{{ row.member.quantity }}</span></template>
    <template #unit="{ row }">{{ row.member.product.price ? money(row.member.product.price) : '缺价' }}</template>
    <template #price="{ row }"><BundlePrice :members="row.bundle.members" /></template>
    <template #shelf="{ row }"><ProductListStatusTag :status="row.bundle.shelf" /></template>
    <template #status="{ row }"><BundleStatus :shelf="row.bundle.shelf" /></template>
    <template #actions="{ row }"><RowActions :bundle="row.bundle" :direct="selectedLayout" @action="act" /></template>
    <template #body>
      <template v-if="searchActive">
        <div v-if="hits.length" class="bh-search-results">
          <article v-for="{ product, matches } in groupedHits" :key="product.id" class="bh-hit">
            <header>
              <MemberLine :member="{ product, quantity: 1 }" :show-quantity="false" meta="both" />
              <span class="bh-muted">{{ matches.length }} 套关联</span>
            </header>
            <div v-for="bundle in matches" :key="bundle.id" class="bh-hit-row">
              <div class="bh-members-row">
                <MemberLine v-for="member in bundle.members" :key="member.product.id" :member="member" mode="text" meta="none" />
              </div>
              <BundlePrice :members="bundle.members" />
              <RowActions :bundle="bundle" @action="act" />
            </div>
            <div v-if="!matches.length" class="bh-no-relation">暂无关联套装</div>
          </article>
        </div>
        <t-empty v-else title="未找到匹配商品" description="可更换商品名称或 ID 再查询。" />
      </template>
      <t-empty v-else-if="!bundles.length" title="暂无组合套装" />
      <div v-else-if="variant === '02'" class="bh-card-grid">
        <article v-for="bundle in bundles" :key="bundle.id" class="bh-card">
          <header class="bh-card-top"><span>{{ bundle.members.length }} 款成员</span><BundleStatus :shelf="bundle.shelf" /></header>
          <div class="bh-card-members">
            <MemberLine v-for="member in bundle.members" :key="member.product.id" :member="member" mode="tile" />
          </div>
          <footer class="bh-card-bottom">
            <div><span class="bh-field">组合参考价</span><BundlePrice :members="bundle.members" /></div>
            <RowActions :bundle="bundle" @action="act" />
          </footer>
        </article>
      </div>
      <div v-else-if="selected" class="bh-split">
        <section class="bh-master">
          <header class="bh-section-heading"><h2>套装列表</h2><span>{{ bundles.length }} 套</span></header>
          <div v-for="bundle in bundles" :key="bundle.id" class="bh-master-row" :class="{ 'bh-current': selected.id === bundle.id }">
            <div>
              <div class="bh-master-names">
                <MemberLine v-for="member in bundle.members" :key="member.product.id" :member="member" mode="text" meta="none" />
              </div>
              <div class="bh-master-meta"><BundleStatus :shelf="bundle.shelf" /><BundlePrice :members="bundle.members" /></div>
            </div>
            <t-button variant="text" shape="square" :theme="selected.id === bundle.id ? 'primary' : 'default'"
              :aria-label="'查看明细，' + summary(bundle.members)" :aria-pressed="selected.id === bundle.id"
              @click="selectedId = bundle.id"><t-icon name="chevron-right" /></t-button>
          </div>
        </section>
        <section class="bh-detail">
          <header class="bh-section-heading"><h2>成员明细</h2><BundleStatus :shelf="selected.shelf" /></header>
          <div v-for="member in selected.members" :key="member.product.id" class="bh-detail-line">
            <MemberLine :member="member" meta="both" />
            <div class="bh-detail-amount"><span>{{ member.product.price ? money(multiply(member)) : '缺价' }}</span>
              <small>单价 {{ member.product.price ? money(member.product.price) : '缺价' }}</small>
            </div>
          </div>
          <div class="bh-detail-total"><span>组合参考价</span><BundlePrice :members="selected.members" /></div>
          <RowActions :bundle="selected" @action="act" />
        </section>
      </div>
    </template>
  </ListFrame>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import type { TableProps } from 'tdesign-vue-next';
import type { ListTab } from '../../src/components/foundation/official/types';
import ProductListStatusTag from '../../src/components/ProductListStatusTag.vue';
import { kinds, money, summary, type Bundle, type BundleAction, type Kind, type Member, type Price, type Product, type RecycleAction } from './fixtures';
import BundlePrice from './BundlePrice.vue';
import BundleStatus from './BundleStatus.vue';
import ListFrame from './ListFrame.vue';
import MemberLine from './MemberLine.vue';
import RowActions from './RowActions.vue';

const props = defineProps<{
  variant: string; keyword: string; activeTab: string; tabs: ListTab[]; searchActive: boolean;
  hits: Product[]; searchBundles: Bundle[]; bundles: Bundle[]; selectedKeys: number[]; recycleCount: number;
  matchesRecycleSearch?: (product: Product) => boolean;
}>();
const emit = defineEmits<{
  'update:keyword': [value: string]; tab: [value: string]; search: []; reset: []; create: [];
  action: [value: BundleAction, bundle: Bundle]; select: [keys: number[]]; bulk: [action: RecycleAction];
  detail: [product: Product];
}>();
const act = (value: BundleAction, bundle: Bundle) => emit('action', value, bundle);
const selectedLayout = computed(() => props.variant === '01');
const standaloneSearch = computed(() => props.searchActive && !selectedLayout.value);
const showShelf = computed(() => selectedLayout.value && props.activeTab === 'all');
const groupedHits = computed(() => props.hits.map(product => ({
  product, matches: props.searchBundles.filter(bundle => bundle.members.some(member => member.product.id === product.id)),
})));
const searchRows = computed(() => groupedHits.value.flatMap(hit => {
  const key = 'product-' + hit.product.id;
  const bundles = hit.matches.map(bundle => ({ key: key + '-bundle-' + bundle.id, bundle, hitProductId: hit.product.id }));
  return [{ key, hit }, ...(bundles.length ? bundles : [{ key: key + '-empty', noMatches: true }])];
}));
const recycle = computed(() => selectedLayout.value && props.activeTab === 'recycle');
const byKind = (bundle: Bundle, kind: Kind) => bundle.members.filter(member => member.product.kind === kind);
function displayMembers(bundle: Bundle) {
  return selectedLayout.value ? kinds.flatMap(kind => byKind(bundle, kind)) : bundle.members;
}
const kindKeys: Record<Kind, string> = { 成品现货: 'finished', 配件: 'parts', 服务: 'services' };
const columnKey = (kind: Kind) => kindKeys[kind];
const multiply = ({ product, quantity }: Member): Price => [
  product.price![0] * quantity, product.price![1] * quantity,
];
const selectedId = ref(1);
const selected = computed(() => props.bundles.find(bundle => bundle.id === selectedId.value) || props.bundles[0]);
const commonColumns = [
  { colKey: 'price', title: '组合参考价', width: 178 },
  { colKey: 'status', title: '套装状态', width: 100 },
  { colKey: 'actions', title: '操作', width: 124 },
];
const itemColumns = [
  { colKey: 'product', title: '成员商品', minWidth: 170 },
  { colKey: 'kind', title: '类型', width: 105 },
  { colKey: 'quantity', title: '默认数量', width: 100 },
  { colKey: 'unit', title: '参考单价', minWidth: 130 },
];
const tableProps = computed<TableProps | undefined>(() => {
  if (standaloneSearch.value || !['01', '03', '05'].includes(props.variant)) return undefined;
  const ledger = props.variant === '05';
  const leading = ledger ? itemColumns : props.variant === '03'
    ? kinds.map(kind => ({ colKey: kindKeys[kind], title: kind, minWidth: 150 }))
    : [{ colKey: 'members', title: '套装成员 / 默认数量', minWidth: 345 }];
  const data = ledger
    ? props.bundles.flatMap(bundle => bundle.members.map((member, position) => ({
      key: bundle.id + '-' + member.product.id, bundle, member, position,
    })))
    : props.bundles.map(bundle => ({ key: bundle.id, bundle }));
  const columns = [...(recycle.value ? [{ colKey: 'row-select', type: 'multiple' as const, width: 48 }] : []), ...leading, ...(selectedLayout.value ? [
    { colKey: 'price', title: '组合参考价', width: showShelf.value ? 160 : 192 },
    ...(showShelf.value ? [{ colKey: 'shelf', title: '状态', width: 80 }] : []),
    { colKey: 'actions', title: '操作', width: 164 },
  ] : commonColumns)];
  return {
    rowKey: 'key', data: props.searchActive ? searchRows.value : data, selectedRowKeys: props.selectedKeys,
    columns, hover: true, verticalAlign: 'middle',
    size: ledger ? 'small' : 'medium', empty: props.searchActive ? '暂无商品' : '暂无组合套装', tableLayout: 'fixed',
    rowspanAndColspan: props.searchActive || ledger ? ({ row, col }) => {
      if ((row.hit || row.noMatches) && col.colKey === 'members') return { colspan: columns.length };
      if (ledger && row.position === 0 && ['price', 'status', 'actions'].includes(String(col.colKey))) {
        return { rowspan: row.bundle.members.length, colspan: 1 };
      }
      return {};
    } : undefined,
    rowAttributes: ({ row }) => ({ 'data-bundle': row.bundle?.id, 'data-hit-product': row.hit?.product.id }),
  };
});
</script>
