<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { SearchIcon, SaveIcon } from 'tdesign-icons-vue-next';
import AdminListLayout from '@/components/foundation/AdminListLayout.vue';
import AdminPagination from '@/components/foundation/AdminPagination.vue';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import PriceSourceToggle from '@/pages/finished-stock/management/components/PriceSourceToggle.vue';
import SheetCell from './SheetCell.vue';
import { adminFeedback, getSafeErrorMessage } from '@/components/foundation';
import { FORM_VALIDATION_MESSAGE } from '@/utils/submitValidation';
import { ApiFieldError, SessionExpiredError } from '@/services/http';
import type { SlabRecord } from '@/services/slabs';
import type { SlabItem } from '../shared/slabPageModel';
import { useOperationPreflight } from '@/composables/useOperationPreflight';
import defaultImage from '@/pages/store-services/default-image.png';
import SheetProductDetail from './SheetProductDetail.vue';
import {
  sheetRow, missing, display, photo, area, dimensions, canFollow, toggleSource, fill, restoreBlank,
  changed, issue, priceChanges, type Level, type SheetRow,
} from './sheet-data';
import './sheet.css';

const props = defineProps<{
  products: SlabItem[];
  levels: Level[];
  guideRate?: number;
  selected: number[];
  canBatch: (product: SlabItem) => boolean;
  busy: boolean;
  loading: boolean;
  hidden: boolean;
  canEdit: (product: SlabItem) => boolean;
  canView: (product: SlabItem) => boolean;
  saveProduct: (id: number, changes: unknown) => Promise<SlabRecord>;
}>();
const emit = defineEmits<{
  saved: [product: SlabRecord];
  price: [product: SlabItem];
  batch: [];
  'update:selected': [ids: number[]];
}>();
const tiers = computed(() => props.levels.map(level => ({ ...level, key: 'level_' + level.id })));
const rows = ref<SheetRow[]>([]);
const mode = ref('all');
const query = ref('');
const fullscreen = ref(false);
const detail = ref<SheetRow>();
const preview = ref<{ url: string; title: string; video?: boolean }>();
const operations = useOperationPreflight();
const saving = computed(() => operations.pending('save'));
const writable = (row: SheetRow) => props.canEdit(row.product) && row.cost != null;
const locked = (row: SheetRow) => !writable(row) || saving.value || props.busy;
const errors = ref<Record<string, string>>({});
operations.onInvalidate(() => {
  preview.value = undefined;
  detail.value = undefined;
  errors.value = {};
});
const keyOf = (row: SheetRow, key: string) => row.product.id + '/' + key;
const errorFor = (row: SheetRow, key: string) => errors.value[keyOf(row, key)];
function edit(row: SheetRow, key: string, field: 'amount' | 'rate', value: string) {
  if (locked(row)) return;
  delete errors.value[keyOf(row, key)];
  fill(row, key, field, value);
}
function togglePrice(row: SheetRow, key: string, rate?: number) {
  if (locked(row)) return;
  delete errors.value[keyOf(row, key)];
  toggleSource(row, key, rate);
}
function openEditor(row: SheetRow) {
  if (saving.value || props.busy || !props.canEdit(row.product)) return;
  if (dirty.value.some(r => r.product.id === row.product.id)) {
    adminFeedback.warning('请先保存该大板的价格修改');
    return;
  }
  fullscreen.value = false;
  emit('price', row.product);
}
// Replace the saved slab only. Rows on other pages retain their drafts, including failed saves.
watch([() => props.products.slice(), tiers], ([products, levels], [, previousLevels]) => {
  const old = new Map(rows.value.map(row => [row.product.id, row]));
  rows.value = products.filter(props.canView)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id)
    .map(product => {
      const prior = old.get(product.id);
      if (prior?.product === product && levels === previousLevels) return prior;
      const row = sheetRow(product, levels);
      if (prior?.product === product) {
        for (const key of Object.keys(row.prices)) {
          if (prior.prices[key] && changed(prior, key)) row.prices[key] = prior.prices[key];
        }
      }
      return row;
    });
  if (detail.value) detail.value = rows.value.find(r => r.product.id === detail.value?.product.id);
}, { immediate: true });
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
    [row.product.name, row.product.id, row.product.code].some(s => String(s).toLowerCase().includes(text)));
});
// Filtering uses the saved version. A completed cell must not remove the row mid-entry.
const missingRows = computed(() => hits.value.filter(row => missing(row, tiers.value)));
const visible = computed(() => mode.value === 'missing' ? missingRows.value : hits.value);
const firstRow = computed(() => (current.value - 1) * pageSize.value);
const pageRows = computed(() => visible.value.slice(firstRow.value, firstRow.value + pageSize.value));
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
const fieldCount = computed(() => 1 + tiers.value.length * inputs.length);
const dirty = computed(() => rows.value.filter(row => writable(row) &&
  Object.keys(row.prices).some(key => changed(row, key))));
const batchIds = computed(() => rows.value.filter(r => props.canBatch(r.product)).map(r => r.product.id));
const pageIds = computed(() => pageRows.value.filter(r => props.canBatch(r.product)).map(r => r.product.id));
const selectedSet = computed(() => new Set(props.selected));
const selectedOnPage = computed(() => pageIds.value.filter(id => selectedSet.value.has(id)).length);
watch(batchIds, ids => {
  const allowed = new Set(ids);
  const selected = props.selected.filter(id => allowed.has(id));
  if (selected.length !== props.selected.length) emit('update:selected', selected);
});
function select(ids: number[], checked: boolean) {
  if (props.busy || saving.value) return;
  const selected = new Set(props.selected);
  ids.forEach(id => checked ? selected.add(id) : selected.delete(id));
  emit('update:selected', [...selected]);
}
function openBatch() {
  if (props.busy || saving.value) return;
  if (dirty.value.some(row => selectedSet.value.has(row.product.id))) {
    adminFeedback.warning('请先保存所选大板的价格修改');
    return;
  }
  fullscreen.value = false;
  emit('batch');
}
function save() {
  if (saving.value || props.busy) return;
  const pending = dirty.value;
  if (!pending.length) return adminFeedback.info('没有需要保存的修改');
  errors.value = {};
  for (const row of pending) {
    for (const key of Object.keys(row.prices)) {
      const message = issue(row, key);
      if (message) errors.value[keyOf(row, key)] = message;
    }
  }
  if (Object.keys(errors.value).length) {
    adminFeedback.error(FORM_VALIDATION_MESSAGE);
    return revealError();
  }
  return operations.execute('save', async currentRequest => {
    let count = 0;
    const failures: string[] = [];
    for (const row of pending) {
      if (!currentRequest()) return;
      const id = row.product.id;
      const changes = priceChanges(row, tiers.value);
      if (!changes) continue;
      try {
        const updated = await props.saveProduct(id, changes);
        if (!currentRequest()) return;
        emit('saved', updated);
        count++;
      } catch (error) {
        if (!currentRequest() || error instanceof SessionExpiredError) return;
        if (error instanceof ApiFieldError) {
          for (const { field, message } of error.fields) {
            const level = /^markupPrices\.(\d+)\./.exec(field)?.[1];
            if (level || field.startsWith('guidePrice')) {
              errors.value[keyOf(row, level ? 'level_' + level : 'guide')] = message;
            }
          }
        }
        failures.push('商品ID ' + id + '，' + getSafeErrorMessage(error, '价格保存失败'));
      }
    }
    if (failures.length) {
      const savedCount = count ? '已保存 ' + count + ' 片大板，' : '';
      adminFeedback.error(savedCount + failures.length + ' 片大板未保存。' + failures[0]);
      if (Object.keys(errors.value).length) void nextTick(revealError);
    } else if (count) {
      adminFeedback.success('已保存 ' + count + ' 片大板的价格');
    }
  });
}
async function revealError() {
  const [id, key] = Object.keys(errors.value)[0].split('/');
  if (!visible.value.some(row => String(row.product.id) === id)) {
    query.value = '';
    mode.value = 'all';
  }
  await nextTick();
  const row = visible.value.findIndex(r => String(r.product.id) === id);
  const column = key === 'guide' ? 0 : 1 + 2 * tiers.value.findIndex(level => level.key === key);
  await move(row, column);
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
watch([() => props.hidden, () => props.loading, pageRows], measure, { flush: 'post' });

// Arrow-key navigation can scroll the table while the pointer is outside it.
function syncHeader({ e }: { e: Event }) {
  if (!fullscreen.value || !(e.target instanceof HTMLElement)) return;
  const header = sheetFrame.value?.querySelector<HTMLElement>('.t-table__affixed-header-elm');
  if (header && header.scrollLeft !== e.target.scrollLeft) header.scrollLeft = e.target.scrollLeft;
}

async function move(row: number, column: number) {
  if (column < 0 || column >= fieldCount.value || saving.value) return;
  const step = row < Number(document.activeElement?.getAttribute('data-row')) ? -1 : 1;
  while (visible.value[row] && !writable(visible.value[row])) row += step;
  if (row < 0 || row >= visible.value.length) return;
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
  const pinnedEnd = grid?.querySelector('[data-slab]')?.closest('td')?.getBoundingClientRect().right;
  if (grid && pinnedEnd) {
    cell.style.scrollMarginInlineStart = (pinnedEnd - grid.getBoundingClientRect().left) + 'px';
    cell.style.scrollMarginInlineEnd = '56px';
    const headerHeight = grid.querySelector('.t-table__affixed-header-elm')?.getBoundingClientRect().height ?? 0;
    cell.style.scrollMarginBlockStart = fullscreen.value ? (toolbarHeight.value + headerHeight) + 'px' : '40px';
  }
  cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function measure() {
  if (!sheetFrame.value || props.hidden) return;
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
  { colKey: 'photo', title: 'photoTitle', align: 'center', fixed: 'left' },
  { colKey: 'product', title: '大板名称 / 商品ID', fixed: 'left' },
  { colKey: 'slab', title: '大板编号 / 尺寸', fixed: 'left' },
  { colKey: 'reference', title: '成本/指导价', align: 'center' },
].map(col => ({ ...col, className: 'sheet-text sheet-reference' }));
const columns = computed(() => [
  ...referenceColumns,
  ...tiers.value.map(level => ({ colKey: level.key, title: level.name, align: 'center', className: 'sheet-text' })),
  { colKey: 'actions', title: '操作', align: 'center', fixed: 'right', className: 'sheet-text', width: 56, attrs: { style: { minWidth: '56px' } } },
]);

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
let resizeFrame = 0;
function scheduleMeasure() {
  cancelAnimationFrame(resizeFrame);
  resizeFrame = requestAnimationFrame(measure);
}
onMounted(() => {
  measure();
  observer = new ResizeObserver(scheduleMeasure);
  const toolbar = board.value?.querySelector('.zdm-admin-list-layout__toolbar');
  if (toolbar) observer.observe(toolbar);
  if (board.value) observer.observe(board.value);
  if (sheetFrame.value) observer.observe(sheetFrame.value);
  window.addEventListener('resize', measure);
  window.addEventListener('keydown', escape, true);
});
onUnmounted(() => {
  observer.disconnect();
  cancelAnimationFrame(resizeFrame);
  window.removeEventListener('resize', measure);
  window.removeEventListener('keydown', escape, true);
});
</script>

<template>
  <Teleport to="body" :disabled="!fullscreen">
    <div ref="board" v-show="!hidden" class="sheet-board" data-slab-look="07" :class="{ expanded: fullscreen, 'admin-layout': fullscreen }" aria-label="大板定价">
      <AdminListLayout class="sheet-layout">
        <template #toolbar>
          <AdminListToolbar has-actions has-auxiliary>
            <div class="sheet-search">
              <t-input v-model="query" clearable aria-label="搜索大板名称、ID或大板编号"
                data-query-search-scope="大板名称/ID/大板编号" placeholder="请输入大板名称/ID/大板编号">
                <template #prefixIcon><SearchIcon /></template>
              </t-input>
            </div>
            <t-radio-group v-model="mode" variant="default-filled" aria-label="按缺价范围筛选">
              <t-radio-button value="all">全部大板 {{ hits.length }}</t-radio-button>
              <t-radio-button value="missing">缺价大板 {{ missingRows.length }}</t-radio-button>
            </t-radio-group>
            <template #auxiliary>
              <span class="unsaved" aria-live="polite">{{ dirty.length ? dirty.length + ' 片大板未保存' : '' }}</span>
              <t-button v-if="selected.length" key="batch-price" :disabled="busy || saving"
                :theme="buttonTheme('edit')" @click="openBatch">批量定价（{{ selected.length }}）</t-button>
              <t-button v-if="products.some(canEdit)" key="save" :loading="operations.indicator('save')" :disabled="busy || saving" :theme="buttonTheme('save')" @click="save">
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
            <t-table row-key="product.id" :data="pageRows" :columns="columns"
              :header-affixed-top="headerAffix" @scroll-x="syncHeader"
              :loading="loading" :bordered="false" size="small" :max-height="fullscreen ? undefined : tableHeight" table-layout="auto" table-content-width="100%"
              empty="没有符合条件的大板">
              <template #photoTitle>
                <div v-if="batchIds.length" class="photo-title">
                  <span>缩略图</span>
                  <t-checkbox aria-label="选择本页可批量定价的大板"
                    :disabled="!pageIds.length || busy || saving"
                    :checked="!!pageIds.length && selectedOnPage === pageIds.length"
                    :indeterminate="!!selectedOnPage && selectedOnPage < pageIds.length"
                    @change="(checked: boolean) => select(pageIds, checked)" />
                </div>
                <span v-else>缩略图</span>
              </template>
              <template #photo="{ row }">
                <div class="photo-cell">
                  <button type="button" class="thumb" :aria-label="'查看图片 ' + row.product.code"
                    :disabled="!photo(row.product).url" @click="preview = photo(row.product)">
                    <img :src="photo(row.product).url || defaultImage" :alt="row.product.name" />
                  </button>
                  <t-checkbox v-if="canBatch(row.product)" class="row-select" :class="{ picked: selectedSet.has(row.product.id) }"
                    :aria-label="'选择大板 ' + row.product.id" :disabled="busy || saving" :checked="selectedSet.has(row.product.id)"
                    @change="(checked: boolean) => select([row.product.id], checked)" />
                </div>
              </template>
              <template #product="{ row }">
                <div class="identity" :data-product="row.product.id">
                  <div :title="row.product.name">{{ row.product.name }}</div>
                  <span>商品ID {{ row.product.id }}
                    <span v-if="canEdit(row.product)" class="table-actions product-pricing">
                      <t-link size="small" :theme="buttonTheme('edit')" hover="color" title="打开单片定价"
                        :disabled="saving || busy" @click="openEditor(row)">定价</t-link>
                    </span>
                  </span>
                </div>
              </template>
              <template #slab="{ row }">
                <div class="identity" :data-slab="row.product.code">
                  <strong :title="row.product.code">{{ row.product.code || '—' }}</strong>
                  <span>{{ dimensions(row.product) }} · {{ area(row.product) }}</span>
                </div>
              </template>
              <template #reference="{ row, rowIndex }">
                <div class="number">
                  <div class="cost-line">
                    <span>成：</span>
                    <span v-if="row.cost != null" class="cost-value">{{ display(row.cost) }}</span>
                    <span v-else class="cost-missing" title="成本价未填写">未填写</span>
                  </div>
                  <span>指：</span>
                  <SheetCell :key="row.product.id + '-guide'" class="guide-value"
                    :row="firstRow + rowIndex" :column="0" :columns="fieldCount" :rows="visible.length"
                    hint="指导价" :label="row.product.id + ' 指导价'" :value="row.prices.guide.amount"
                    :dirty="changed(row, 'guide')" :readonly="locked(row)" :error="errorFor(row, 'guide')"
                    @write="edit(row, 'guide', 'amount', $event)" @leave="restoreBlank(row, 'guide')" @move="move" />
                  <PriceSourceToggle :source="row.prices.guide.source" :available="guideRate != null" :readonly="locked(row)"
                    @toggle="togglePrice(row, 'guide', guideRate)" />
                  <span v-if="errorFor(row, 'guide')" class="sheet-error" role="alert">{{ errorFor(row, 'guide') }}</span>
                </div>
              </template>
              <template v-for="(level, index) in tiers" :key="level.key" #[level.key]="{ row, rowIndex }">
                <div class="price-pair">
                  <SheetCell v-for="(input, offset) in inputs" :key="row.product.id + level.key + input.field"
                    :row="firstRow + rowIndex" :column="1 + index * inputs.length + offset"
                    :columns="fieldCount" :rows="visible.length"
                    :hint="input.label" :value="row.prices[level.key][input.field]"
                    :label="row.product.id + ' ' + level.name + '，' + input.label"
                    :dirty="changed(row, level.key)" :readonly="locked(row)" :error="errorFor(row, level.key)"
                    @write="edit(row, level.key, input.field, $event)" @leave="restoreBlank(row, level.key)" @move="move" />
                  <PriceSourceToggle :source="row.prices[level.key].source" :readonly="locked(row)" :available="canFollow(level)"
                    @toggle="togglePrice(row, level.key, level.priceCoefficient)" />
                  <span v-if="errorFor(row, level.key)" class="sheet-error" role="alert">{{ errorFor(row, level.key) }}</span>
                </div>
              </template>
              <template #actions="{ row }">
                <t-link size="small" :theme="buttonTheme('view')" hover="color" :aria-label="'查看商品详情 ' + row.product.id"
                  @click="detail = row">详情</t-link>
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
  <t-drawer :visible="!!detail" header="商品详情" :close-btn="true" placement="right" :footer="false"
    size="min(872px, 100%)" @close="detail = undefined">
    <SheetProductDetail v-if="detail" :slab="detail.product" @preview="preview = $event" />
  </t-drawer>
  <AdminMediaPreviewDialog :visible="!!preview" :header="preview?.title ?? ''"
    @update:visible="v => { if (!v) preview = undefined }">
    <div v-if="preview" class="zdm-media-preview__group"><video v-if="preview.video" :src="preview.url" controls playsinline /><img v-else :src="preview.url" :alt="preview.title" /></div>
  </AdminMediaPreviewDialog>
</template>

<style scoped>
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
.sheet-search { width: clamp(284px, 20vw, 348px); margin-right: 12px; }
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
.sheet-error { grid-column: 1 / -1; color: var(--td-error-color); font: var(--td-font-body-small); white-space: normal; }
.photo-title { position: relative; display: inline-flex; align-items: center; justify-content: center; }
.photo-title .t-checkbox { position: absolute; background: var(--head); }
.photo-title:has(.t-checkbox:is(.t-is-checked, .t-is-indeterminate)) > span { visibility: hidden; }
@media (hover: hover) {
  .photo-title:not(:hover, :focus-within) .t-checkbox:not(.t-is-checked, .t-is-indeterminate) { opacity: 0; }
  .photo-title:is(:hover, :focus-within) > span { visibility: hidden; }
}
@media (hover: none) { .photo-title > span { visibility: hidden; } }
.photo-cell { position: relative; width: max-content; margin-inline: auto; }
.row-select {
  position: absolute;
  top: 0;
  left: 0;
  border-radius: var(--td-radius-small);
  background: var(--td-bg-color-container);
}
.product-pricing { display: inline-flex; margin-inline-start: var(--td-comp-margin-xs); }
@media (hover: hover) {
  .grid-box :deep(tr:not(:hover):not(:focus-within)) :is(.product-pricing, .row-select:not(.picked)) { opacity: 0; }
}
.thumb:disabled { cursor: default; }
.thumb { display: block; width: 44px; height: 44px; border: none; padding: 0;
  margin-inline: auto; border-radius: var(--td-radius-default); overflow: hidden; cursor: zoom-in;
  background: var(--td-bg-color-secondarycontainer); }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.identity { display: grid; gap: 2px; }
[data-product] { min-width: 9em; }
[data-slab] { min-width: 14em; }
.identity > :first-child { max-width: 16em; overflow: hidden; text-overflow: ellipsis; }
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
  .sheet-search { margin-right: 4px; }
}
</style>
