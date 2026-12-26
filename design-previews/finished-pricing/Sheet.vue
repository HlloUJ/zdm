<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { SearchIcon, SaveIcon } from 'tdesign-icons-vue-next';
import { Card, MessagePlugin } from 'tdesign-vue-next';
import AdminTopNav from './AdminTopNav.vue';
import AdminSideMenu from './AdminSideMenu.vue';
import AdminListLayout from '@/components/foundation/AdminListLayout.vue';
import AdminPagination from '@/components/foundation/AdminPagination.vue';
import ProductDetail from '@/pages/finished-stock/management/components/ProductDetail.vue';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import PriceSourceToggle from '@/pages/finished-stock/management/components/PriceSourceToggle.vue';
import SheetCell from './SheetCell.vue';
import SheetProductDetail, { detailLooks } from './SheetProductDetail.vue';
import { categoryExamples, categoryFields } from './category-examples';
import {
  sheetRows, tiers, missing, display, fill, picture, sheetProductDetail, canFollow, toggleTier, writeGuide, toggleGuide,
  type Prices, type SheetRow, type Tier,
} from './sheet-data';

const props = defineProps<{ look?: string; reviewDetail?: boolean; categoryReview?: boolean }>();
const rows = ref(sheetRows());
const copyPrices = (prices: Prices) =>
  Object.fromEntries(Object.entries(prices).map(([key, value]) => [key, { ...value }])) as Prices;
const saved = ref(Object.fromEntries(rows.value.map(r => [r.sku.id, copyPrices(r.prices)])));
const mode = ref('all');
const query = ref('');
const fullscreen = ref(false);
const specLabels = { feature: '款式', dimension: '尺寸' };
const detail = ref<ReturnType<typeof sheetProductDetail>>();
const detailId = ref(detailLooks.find(item => location.hash === '#' + item.id)?.id ?? 'A');
// Only the A–E comparison entry retains the earlier drawer layouts.
const detailLook = computed(() => props.look === '07' && (!props.reviewDetail || props.categoryReview)
  ? { id: 'adaptive' as const, width: 872 }
  : detailLooks.find(item => item.id === detailId.value) ?? detailLooks[0]);
const fields = computed(() => detailLook.value.id === 'adaptive' && detail.value
  ? categoryFields(detail.value, specLabels) : undefined);
function showExample(category: string) {
  const sample = categoryExamples.find(item => item.category === category);
  if (!sample) return;
  const row = rows.value.find(item => item.sku.id === sample.sku);
  if (row) detail.value = sheetProductDetail(row, rows.value);
}
if (props.categoryReview) {
  const sample = categoryExamples.find(item => location.hash === '#' + item.sku);
  showExample(sample?.category ?? '卫浴 / 一体盆');
} else if (props.reviewDetail) detail.value = sheetProductDetail(rows.value[0], rows.value);
const detailPicker = props.reviewDetail && !new URLSearchParams(location.search).has('page');
const preview = ref<{ url: string; title: string }>();
function previewImage({ url }: { url: string }) {
  preview.value = { url, title: '商品图片' };
}
const board = ref<HTMLElement>();
const sheetFrame = ref<HTMLElement>();
const tableHeight = ref(640);
const toolbarHeight = ref(0);
const headerAffix = computed(() => fullscreen.value && {
  container: () => board.value!,
  offsetTop: toolbarHeight.value,
});
const current = ref(1);
const pageSize = ref(10);

const hits = computed(() => {
  const text = query.value.toLowerCase().trim();
  return rows.value.filter(row =>
    [row.product.name, row.product.id, row.sku.id].some(s => s.toLowerCase().includes(text)));
});
// Filtering uses the saved version. A completed cell must not remove the row mid-entry.
const missingRows = computed(() => hits.value.filter(row => missing(saved.value[row.sku.id])));
const visible = computed(() => mode.value === 'specs' ? missingRows.value : hits.value);
const firstRow = computed(() => (current.value - 1) * pageSize.value);
const pageRows = computed(() => visible.value.slice(firstRow.value, firstRow.value + pageSize.value));
// The grouped view distinguishes adjacent products without merging their rows.
const pageProducts = computed(() => [...new Set(pageRows.value.map(row => row.product.id))]);
function productBreak({ row, rowIndex }: { row: SheetRow; rowIndex: number }) {
  return {
    'product-end': pageRows.value[rowIndex + 1]?.product.id !== row.product.id,
    'tinted-product': pageProducts.value.indexOf(row.product.id) % 2 === 1,
  };
}
// Keep the pending tier visible even when the corresponding column is off screen.
function pendingLabels(row: SheetRow) {
  const labels = tiers.filter(t => row.prices[t.key].amount === '' || row.prices[t.key].rate === '')
    .map(t => t.label.replace('级门店', ''));
  if (row.prices.guide.amount === '') labels.unshift('指导价');
  return labels.length ? '待填 ' + labels.join('、') : '';
}
// AdminPagination keeps the current page when possible and clamps it on a size change.
watch([query, mode], () => { current.value = 1; });
watch(() => visible.value.length, count => {
  current.value = Math.min(current.value, Math.max(1, Math.ceil(count / pageSize.value)));
});
watch([current, query, mode, pageSize], () => {
  sheetFrame.value?.querySelector('.t-table__content')?.scrollTo(0, 0);
  if (fullscreen.value) board.value?.scrollTo({ top: 0 });
}, { flush: 'post' });
const inputs = [{ field: 'rate', label: '系数' }, { field: 'amount', label: '门店拿货价' }] as const;
const fieldCount = 1 + tiers.length * inputs.length;
function guideChanged(row: SheetRow) {
  const previous = saved.value[row.sku.id].guide;
  return row.prices.guide.amount !== previous.amount || row.prices.guide.source !== previous.source;
}
function tierChanged(row: SheetRow, key: Tier) {
  const previous = saved.value[row.sku.id][key];
  const price = row.prices[key];
  return price.source !== previous.source || price.rate !== previous.rate || price.amount !== previous.amount;
}
const dirty = computed(() => rows.value.filter(row =>
  guideChanged(row) || tiers.some(level => tierChanged(row, level.key))));
function save() {
  const pending = dirty.value;
  if (!pending.length) return MessagePlugin.info('没有需要保存的修改');
  for (const r of pending) saved.value[r.sku.id] = copyPrices(r.prices);
  MessagePlugin.success('已在预览中保存 ' + pending.length + ' 个规格的修改');
}
// Keep one highlight across the body and affixed header without rerendering the price editors.
let highlighted: HTMLTableCellElement | null = null;
function highlightCell(target?: EventTarget | null) {
  const cell = target instanceof Element
    ? target.closest<HTMLTableCellElement>('tbody td.sheet-text') : null;
  if (highlighted === cell) return;
  const previous = highlighted?.cellIndex;
  const column = cell?.cellIndex;
  highlighted?.parentElement?.removeAttribute('data-active-row');
  cell?.parentElement?.setAttribute('data-active-row', '');
  if (column !== previous) {
    sheetFrame.value?.querySelectorAll('tr').forEach(tr => {
      if (previous !== undefined) tr.cells[previous]?.removeAttribute('data-active-column');
      if (column !== undefined) tr.cells[column]?.setAttribute('data-active-column', '');
    });
  }
  highlighted = cell;
}
function followPointer(event?: PointerEvent) {
  const editor = document.activeElement?.matches('.sheet-value') ? document.activeElement : null;
  // Scrolling a focused cell into view can move another cell under a stationary pointer.
  if (editor && event?.type === 'pointerover') return;
  const hovered = event?.target instanceof Element ? event.target.closest('td.sheet-text') : null;
  highlightCell(hovered ?? editor);
}
watch([fullscreen, pageRows], () => highlightCell());
watch(() => props.look, measure, { flush: 'post' });

// Arrow-key navigation can scroll the table while the pointer is outside it.
function syncHeader({ e }: { e: Event }) {
  if (!fullscreen.value || !(e.target instanceof HTMLElement)) return;
  const header = sheetFrame.value?.querySelector<HTMLElement>('.t-table__affixed-header-elm');
  if (header && header.scrollLeft !== e.target.scrollLeft) header.scrollLeft = e.target.scrollLeft;
}

async function move(row: number, column: number) {
  if (row < 0 || column < 0 || row >= visible.value.length || column >= fieldCount) return;
  const page = Math.floor(row / pageSize.value) + 1;
  if (page !== current.value) {
    current.value = page;
    await nextTick();
  }
  const target = board.value?.querySelector<HTMLElement>('[data-row="' + row + '"][data-field="' + column + '"]');
  if (!target) return;
  target.focus({ preventScroll: true });
  // Keep both fields of a tier visible between the pinned columns when navigating.
  const cell = target.closest('td') ?? target;
  const grid = sheetFrame.value;
  const pinnedEnd = grid?.querySelector('[data-spec]')?.closest('td')?.getBoundingClientRect().right;
  if (grid && pinnedEnd) {
    cell.style.scrollMarginInlineStart = (pinnedEnd - grid.getBoundingClientRect().left) + 'px';
    cell.style.scrollMarginInlineEnd = '56px';
    const headerHeight = grid.querySelector('.t-table__affixed-header-elm')?.getBoundingClientRect().height ?? 0;
    cell.style.scrollMarginBlockStart = fullscreen.value ? (toolbarHeight.value + headerHeight) + 'px' : '40px';
  }
  cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function measure() {
  if (!sheetFrame.value) return;
  if (fullscreen.value) {
    toolbarHeight.value = board.value?.querySelector('.zdm-admin-list-layout__toolbar')?.getBoundingClientRect().height ?? 0;
    return;
  }
  const rect = sheetFrame.value.getBoundingClientRect();
  const pager = board.value?.querySelector('.zdm-admin-list-layout__pagination')?.getBoundingClientRect().height ?? 64;
  const available = Math.max(180, window.innerHeight - rect.top - pager - 56);
  const head = sheetFrame.value.querySelector('thead')?.getBoundingClientRect().height || 37;
  const height = sheetFrame.value.querySelector('tbody tr:not(:only-child)')?.getBoundingClientRect().height || 61;
  const rowsInView = Math.min(pageSize.value, Math.max(1, Math.floor((available - head - 2) / height)));
  tableHeight.value = head + rowsInView * height + 2;
}
const referenceColumns = [
  { colKey: 'photo', title: '缩略图', align: 'center', fixed: 'left' },
  { colKey: 'product', title: '商品名称 / 商品ID', fixed: 'left' },
  { colKey: 'spec', title: '规格 / 规格ID', fixed: 'left' },
  { colKey: 'reference', title: '成本/指导价', align: 'center' },
].map(col => ({ ...col, className: 'sheet-text sheet-reference' }));
const columns = [
  ...referenceColumns,
  ...tiers.map(level => ({ colKey: level.key, title: level.label, align: 'center', className: 'sheet-text' })),
  { colKey: 'actions', title: '操作', align: 'center', fixed: 'right', className: 'sheet-text', width: 56, attrs: { style: { minWidth: '56px' } } },
];

async function toggle() {
  const focus = document.activeElement;
  fullscreen.value = !fullscreen.value;
  await nextTick();
  measure();
  if (focus instanceof HTMLElement && board.value?.contains(focus)) focus.focus({ preventScroll: true });
}
function escape(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !fullscreen.value || detail.value || preview.value) return;
  if (Array.from(document.querySelectorAll('.t-dialog')).some(dialog => dialog.getClientRects().length)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  void toggle();
}
let observer: ResizeObserver;
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  const toolbar = board.value?.querySelector('.zdm-admin-list-layout__toolbar');
  if (toolbar) observer.observe(toolbar);
  if (board.value) observer.observe(board.value);
  if (sheetFrame.value) observer.observe(sheetFrame.value);
  window.addEventListener('resize', measure);
  window.addEventListener('keydown', escape, true);
});
onUnmounted(() => {
  observer.disconnect();
  window.removeEventListener('resize', measure);
  window.removeEventListener('keydown', escape, true);
});
</script>

<template>
  <div class="admin-layout">
    <AdminTopNav inert />
    <div class="admin-shell">
      <AdminSideMenu inert />
      <main class="page zdm-admin-responsive-page">
        <Teleport to="body" :disabled="!fullscreen">
          <div ref="board" class="sheet-board" :data-look="props.look" :class="{ expanded: fullscreen, 'admin-layout': fullscreen }" aria-label="成品现货定价">
            <AdminListLayout class="sheet-layout">
              <template #toolbar>
                <AdminListToolbar has-actions has-auxiliary>
                  <div class="sheet-search">
                    <t-input v-model="query" clearable aria-label="搜索商品名称、商品ID或规格ID"
                      data-query-search-scope="商品名称/商品ID/规格ID" placeholder="请输入商品名称/商品ID/规格ID">
                      <template #prefixIcon><SearchIcon /></template>
                    </t-input>
                  </div>
                  <t-radio-group v-model="mode" variant="default-filled" aria-label="按缺价范围筛选">
                    <t-radio-button value="all">全部规格 {{ hits.length }}</t-radio-button>
                    <t-radio-button value="specs">缺价规格 {{ missingRows.length }}</t-radio-button>
                  </t-radio-group>
                  <template #auxiliary>
                    <span class="unsaved" aria-live="polite">{{ dirty.length ? dirty.length + ' 个规格未保存' : '' }}</span>
                    <t-button key="save" :theme="buttonTheme('save')" @click="save">
                      <template #icon><SaveIcon /></template>保存
                    </t-button>
                    <t-button key="screen" class="toggle-screen" shape="square" variant="text"
                      :theme="buttonTheme(fullscreen ? 'exit-fullscreen' : 'fullscreen')"
                      :title="fullscreen ? '退出全屏' : '全屏显示'" :aria-label="fullscreen ? '退出全屏' : '全屏显示'" @click="toggle">
                      <t-icon :name="fullscreen ? 'fullscreen-exit-1' : 'fullscreen-1'" />
                    </t-button>
                  </template>
                </AdminListToolbar>
              </template>
              <template #table>
                <div ref="sheetFrame" class="grid-box"
                  @pointerover="followPointer" @pointermove="followPointer" @pointerleave="followPointer()"
                  @focusin="highlightCell($event.target)" @focusout="highlightCell($event.relatedTarget)"
                  @keydown.capture="highlightCell($event.target)"
                  :style="{ minHeight: !fullscreen && visible.length > pageSize ? tableHeight + 'px' : undefined }">
                  <t-table row-key="sku.id" :data="pageRows" :columns="columns"
                    :header-affixed-top="headerAffix" @scroll-x="syncHeader"
                    :row-class-name="props.look === '09' ? productBreak : undefined"
                    :bordered="!props.look || props.look === '10'" size="small" :max-height="fullscreen ? undefined : tableHeight" table-layout="auto" table-content-width="100%"
                    empty="没有符合条件的规格">
                    <template #photo="{ row }">
                      <button type="button" class="thumb" :aria-label="'查看图片 ' + row.sku.id"
                        :data-source="row.sku.image ? 'spec' : 'product'"
                        @click="preview = { url: picture(row), title: row.sku.image ? '规格图片' : '商品首图' }">
                        <img :src="picture(row)" :alt="row.product.name" />
                      </button>
                    </template>
                    <template #product="{ row }">
                      <div class="identity" :data-product="row.product.id">
                        <div>{{ row.product.name }}</div>
                        <span>商品ID {{ row.product.id }}</span>
                      </div>
                    </template>
                    <template #spec="{ row }">
                      <div class="identity" :data-spec="row.sku.id">
                        <strong>{{ row.sku.feature }} · {{ row.sku.size }} mm</strong>
                        <span class="spec-line">规格ID {{ row.sku.id }}<span v-if="props.look === '11'" class="pending-levels"
                          :title="pendingLabels(row)">{{ pendingLabels(row) }}</span></span>
                      </div>
                    </template>
                    <template #reference="{ row, rowIndex }">
                      <div class="number">
                        <div class="cost-line">
                          <span>成：</span>
                          <span v-if="row.sku.cost != null" class="cost-value">{{ display(row.sku.cost) }}</span>
                          <span v-else class="cost-missing" title="请在成品现货管理的销售规格中补录成本价">未填写</span>
                        </div>
                        <span>指：</span>
                        <SheetCell :key="row.sku.id + '-guide'" class="guide-value"
                          :row="firstRow + rowIndex" :column="0" :columns="fieldCount" :rows="visible.length"
                          hint="指导价" :label="row.sku.id + ' 指导价'" :value="row.prices.guide.amount"
                          :dirty="guideChanged(row)" @write="writeGuide(row, $event)" @move="move" />
                        <PriceSourceToggle :source="row.prices.guide.source" :available="row.sku.cost != null"
                          @toggle="toggleGuide(row)" />
                      </div>
                    </template>
                    <template v-for="(level, index) in tiers" :key="level.key" #[level.key]="{ row, rowIndex }">
                      <div class="price-pair">
                        <SheetCell v-for="(input, offset) in inputs" :key="row.sku.id + level.key + input.field"
                          :row="firstRow + rowIndex" :column="1 + index * inputs.length + offset"
                          :columns="fieldCount" :rows="visible.length"
                          :hint="input.label" :value="row.prices[level.key][input.field]"
                          :label="row.sku.id + ' ' + level.label + '，' + input.label"
                          :dirty="tierChanged(row, level.key)"
                          @write="fill(row, level.key, input.field, $event)" @move="move" />
                        <PriceSourceToggle :source="row.prices[level.key].source" :available="canFollow(level)"
                          @toggle="toggleTier(row, level)" />
                      </div>
                    </template>
                    <template #actions="{ row }">
                      <t-link size="small" :theme="buttonTheme('view')" hover="color" :aria-label="'查看商品详情 ' + row.sku.id"
                        @click="detail = sheetProductDetail(row, rows)">详情</t-link>
                    </template>
                  </t-table>
                </div>
              </template>
              <template #pagination>
                <AdminPagination v-model:current="current" v-model:page-size="pageSize" :total="visible.length" />
              </template>
            </AdminListLayout>
          </div>
        </Teleport>
      </main>
    </div>
    <t-drawer :visible="!!detail" :close-btn="true" placement="right" :footer="false"
      :size="props.look === '07' ? 'min(' + detailLook.width + 'px, 100%)' : 'min(1240px, 100%)'" @close="detail = undefined">
      <template #header>
        <div v-if="detailPicker" class="detail-review" :class="{ 'category-review': categoryReview }">
          商品详情
          <t-radio-group v-if="categoryReview" :value="detail?.category" size="small" variant="default-filled"
            aria-label="切换分类样例" @change="value => showExample(String(value))">
            <t-radio-button v-for="item in categoryExamples" :key="item.sku" :value="item.category" :title="item.note">
              {{ item.category.split(' / ').at(-1) }}<span class="detail-label"> · {{ item.note }}</span>
            </t-radio-button>
          </t-radio-group>
          <t-radio-group v-else v-model="detailId" size="small" variant="default-filled" aria-label="切换详情方案">
            <t-radio-button v-for="item in detailLooks" :key="item.id" :value="item.id" :title="item.name">
              {{ item.id }}<span class="detail-label"> {{ item.name }}</span>
            </t-radio-button>
          </t-radio-group>
        </div>
        <template v-else>商品详情</template>
      </template>
      <SheetProductDetail v-if="detail && props.look === '07'" :product="detail" :labels="specLabels"
        :look="detailLook.id" :fields="fields" @preview="preview = $event" />
      <ProductDetail v-else-if="detail" :product="detail" :attribute-names="specLabels"
        operations drawer-layout @preview="previewImage">
        <template #sales>
          <Card title="规格属性" class="spec-attributes">
            <t-descriptions bordered :column="2">
              <t-descriptions-item v-for="(value, key) in detail.variants[0].salesAttributes"
                :key="key" :label="specLabels[key]">{{ value }}</t-descriptions-item>
            </t-descriptions>
          </Card>
        </template>
      </ProductDetail>
    </t-drawer>
    <AdminMediaPreviewDialog :visible="!!preview" :header="preview?.title ?? ''"
      @update:visible="v => { if (!v) preview = undefined }">
      <div v-if="preview" class="zdm-media-preview__group"><img :src="preview.url" :alt="preview.title" /></div>
    </AdminMediaPreviewDialog>
  </div>
</template>

<style scoped>
.detail-review {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-xxl);
  width: 100%;
  container-type: inline-size;
  white-space: nowrap;
}
.detail-label { margin-inline-start: var(--td-size-2); }
@container (max-width: 670px) {
  .category-review .detail-label { display: none; }
}
@container (max-width: 504px) {
  .detail-label { display: none; }
}
@media (max-width: 440px) {
  .category-review { gap: var(--td-comp-margin-xs); }
}
.sheet-board { min-width: 0; }
.sheet-layout { grid-template-columns: minmax(0, 1fr); }
.sheet-board.expanded {
  position: fixed;
  inset: 0;
  z-index: 500;
  isolation: isolate;
  overscroll-behavior: contain;
  background: var(--td-bg-color-container);
  overflow: auto;
}
.sheet-board.expanded .sheet-layout { padding-top: 0; }
.sheet-board.expanded .grid-box { isolation: isolate; }
.sheet-board.expanded :deep(.zdm-admin-list-layout__toolbar) {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--td-bg-color-container);
  padding-block: var(--td-comp-paddingTB-xxl) var(--td-comp-margin-xxl);
  margin-bottom: 0;
}
.sheet-search { width: clamp(252px, 20vw, 348px); margin-right: 12px; }
.unsaved { color: var(--td-brand-color); margin-right: 8px; }
.grid-box { min-width: 0; font-variant-numeric: tabular-nums; }
/* With hidden scrollbars the affixed header needs its full height, including the bottom rule. */
.sheet-board.expanded .grid-box :deep(.t-table__affixed-header-elm-wrap) { overflow: visible; }
.sheet-board.expanded .grid-box :deep(.t-table__affixed-header-elm) {
  box-sizing: content-box;
  border-inline-end: 1px solid var(--td-component-border);
  scrollbar-width: none;
}
.sheet-board.expanded, .grid-box :deep(.t-table__content) { scrollbar-width: none; }
.sheet-board.expanded::-webkit-scrollbar,
.grid-box :deep(.t-table__content::-webkit-scrollbar),
.grid-box :deep(.t-table__affixed-header-elm::-webkit-scrollbar),
.grid-box :deep(.t-table__scroll-bar-divider) { display: none; }
/* Keep the same gray across the row, column, header and intersection. */
.sheet-board .grid-box :deep([data-active-row] > td),
.sheet-board .grid-box :deep([data-active-column]) {
  background-color: var(--td-bg-color-container-hover);
}
.sheet-board:not([data-look]) .grid-box :deep(.sheet-text:has(.sheet-value.blank)) {
  outline: 1px solid var(--td-error-color);
  outline-offset: -1px;
}
.thumb { display: block; width: 44px; height: 44px; border: none; padding: 0;
  margin-inline: auto; border-radius: var(--td-radius-default); overflow: hidden; cursor: zoom-in;
  background: var(--td-bg-color-secondarycontainer); }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.identity { display: grid; gap: 2px; }
[data-product] { min-width: 9em; }
[data-spec] { min-width: 14em; }
.grid-box :deep(.sheet-text) { font: var(--td-font-body-small); white-space: nowrap; }
.grid-box :deep(.sheet-reference) { color: var(--td-text-color-secondary); }
.grid-box .identity strong { font: var(--td-font-mark-small); color: var(--td-text-color-primary); }
.number {
  display: grid;
  grid-template-columns: 2em 84px 22px;
  align-items: center;
  column-gap: var(--td-comp-margin-xs);
  width: max-content;
  margin-inline: auto;
}
.cost-line {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
}
.cost-line > :last-child { text-align: right; padding-right: var(--td-comp-paddingLR-s); }
.cost-missing { color: var(--td-error-color); }
.number .guide-value {
  height: var(--td-comp-size-xs);
  padding-block: calc((var(--td-comp-size-xs) - var(--td-line-height-body-small)) / 2);
}
.number .guide-value:not(.dirty):not(:focus) { color: var(--td-text-color-secondary); }
.price-pair {
  display: grid;
  grid-template-columns: 61px 92px 22px;
  align-items: center;
  gap: var(--td-size-3);
  width: max-content;
  margin-inline: auto;
}
@media (max-width: 1879px) {
  .sheet-board.expanded .price-pair { grid-template-columns: 52px 79px 22px; }
  .sheet-board.expanded .price-pair .sheet-value { padding-inline: var(--td-size-2); }
}
@media(max-width: 1279px) {
  .sheet-search { width: 240px; margin-right: 4px; }
}
</style>
