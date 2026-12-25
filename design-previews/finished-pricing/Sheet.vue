<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { SearchIcon, SaveIcon } from 'tdesign-icons-vue-next';
import { MessagePlugin } from 'tdesign-vue-next';
import AdminTopNav from './AdminTopNav.vue';
import AdminSideMenu from './AdminSideMenu.vue';
import AdminListLayout from '@/components/foundation/AdminListLayout.vue';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import AdminMediaPreviewDialog from '@/components/foundation/AdminMediaPreviewDialog.vue';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import SheetCell from './SheetCell.vue';
import { sheetRows, tiers, missing, display, fill, picture, type Prices, type SheetRow } from './sheet-data';

const rows = ref(sheetRows());
const copyPrices = (prices: Prices): Prices => ({ a: { ...prices.a }, b: { ...prices.b } });
const saved = ref(Object.fromEntries(rows.value.map(r => [r.sku.id, copyPrices(r.prices)])));
const mode = ref('all');
const query = ref('');
const fullscreen = ref(false);
const detail = ref<SheetRow>();
const preview = ref<SheetRow>();
const board = ref<HTMLElement>();
const sheetFrame = ref<HTMLElement>();
const tableHeight = ref(640);
const narrow = ref(false);

const hits = computed(() => {
  const text = query.value.toLowerCase().trim();
  return rows.value.filter(row =>
    [row.product.name, row.product.id, row.sku.id].some(s => s.toLowerCase().includes(text)));
});
// Filtering uses the saved version. A completed cell must not remove the row mid-entry.
const missingRows = computed(() => hits.value.filter(row => missing(saved.value[row.sku.id])));
const missingProducts = computed(() => new Set(missingRows.value.map(row => row.product.id)));
const visible = computed(() => mode.value === 'specs' ? missingRows.value :
  mode.value === 'products' ? hits.value.filter(row => missingProducts.value.has(row.product.id)) : hits.value);
const spans = computed(() => {
  const lengths = new Map<string, number>();
  for (const row of visible.value) lengths.set(row.product.id, (lengths.get(row.product.id) ?? 0) + 1);
  return lengths;
});
function mergeName({ col, row, rowIndex }: { col: { colKey: string }; row: SheetRow; rowIndex: number }) {
  if (col.colKey === 'product' && row.product.id !== visible.value[rowIndex - 1]?.product.id)
    return { rowspan: spans.value.get(row.product.id), colspan: 1 };
}
const inputs = [{ field: 'rate', label: '系数' }, { field: 'amount', label: '价格' }] as const;
const fieldCount = tiers.length * inputs.length;
const dirty = computed(() => rows.value.filter(row =>
  tiers.some(({ key }) => inputs.some(({ field }) =>
    saved.value[row.sku.id][key][field] !== row.prices[key][field]))));
function save() {
  const pending = dirty.value;
  if (!pending.length) return MessagePlugin.info('没有需要保存的修改');
  for (const r of pending) saved.value[r.sku.id] = copyPrices(r.prices);
  MessagePlugin.success('已在预览中保存 ' + pending.length + ' 个规格的修改');
}
function move(row: number, column: number) {
  if (row < 0 || column < 0 || row >= visible.value.length || column >= fieldCount) return;
  const target = board.value?.querySelector<HTMLElement>('[data-row="' + row + '"][data-field="' + column + '"]');
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function measure() {
  if (!sheetFrame.value) return;
  const rect = sheetFrame.value.getBoundingClientRect();
  narrow.value = rect.width < 1210;
  // Keep whole rows visible above the bottom padding of the sheet and page.
  const available = Math.max(262, window.innerHeight - rect.top - (fullscreen.value ? 32 : 56));
  const head = sheetFrame.value.querySelector('thead')?.getBoundingClientRect().height || 74;
  const height = sheetFrame.value.querySelector('tbody tr:not(:only-child)')?.getBoundingClientRect().height || 61;
  const rowsInView = Math.max(1, Math.floor((available - head - 2) / height));
  tableHeight.value = head + rowsInView * height + 2;
}
const columns = computed(() => {
  const small = narrow.value;
  return [
    { colKey: 'photo', title: '缩略图', width: small ? 64 : 90, align: 'center', fixed: 'left' },
    { colKey: 'product', title: '商品名称 / ID', width: small ? 150 : 210, fixed: 'left' },
    { colKey: 'spec', title: '规格 / 规格ID', width: small ? 210 : 234, fixed: 'left' },
    { colKey: 'cost', title: '成本价', align: 'right', width: small ? 80 : 106 },
    { colKey: 'guide', title: '指导价', align: 'right', width: small ? 88 : 106 },
    ...tiers.map(level => ({
      colKey: level.key + '-tier', title: level.label, align: 'center',
      children: [{
        colKey: level.key, title: level.key + '-labels', align: 'center',
        minWidth: small ? 138 : 188, className: 'sheet-text',
      }],
    })),
    { colKey: 'actions', title: '操作', align: 'center', width: 56 },
  ].map(col => ({ ...col, className: 'sheet-text' }));
});

async function toggle() {
  const focus = document.activeElement;
  fullscreen.value = !fullscreen.value;
  await nextTick();
  measure();
  if (focus instanceof HTMLElement && board.value?.contains(focus)) focus.focus({ preventScroll: true });
}
function escape(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !fullscreen.value || detail.value || preview.value) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  void toggle();
}
let observer: ResizeObserver;
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  if (board.value) observer.observe(board.value);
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
          <div ref="board" class="sheet-board" :class="{ expanded: fullscreen }" aria-label="成品现货定价">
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
                    <t-radio-button value="products">缺价商品 {{ missingProducts.size }}</t-radio-button>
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
                <div ref="sheetFrame" class="grid-box">
                  <t-table row-key="sku.id" :data="visible" :columns="columns" :rowspan-and-colspan="mergeName"
                    bordered hover size="small" :max-height="tableHeight" table-content-width="max(100%, 924px)"
                    empty="没有符合条件的规格">
                    <template #photo="{ row }">
                      <button type="button" class="thumb" :aria-label="'查看图片 ' + row.sku.id"
                        :data-source="row.sku.image ? 'spec' : 'product'" @click="preview = row">
                        <img :src="picture(row)" :alt="row.product.name" />
                      </button>
                    </template>
                    <template #product="{ row }">
                      <div class="identity" :data-product="row.product.id">
                        <div>{{ row.product.name }}</div>
                        <span>ID {{ row.product.id }}</span>
                      </div>
                    </template>
                    <template #spec="{ row }">
                      <div class="identity" :data-spec="row.sku.id">
                        <strong>{{ row.sku.feature }} · {{ narrow ? row.sku.size.replaceAll(' ', '') : row.sku.size }} mm</strong>
                        <span>ID {{ row.sku.id }}</span>
                      </div>
                    </template>
                    <template #cost="{ row }"><span class="number">{{ display(row.sku.cost) }}</span></template>
                    <template #guide="{ row }"><span class="number">{{ display(row.guide) }}</span></template>
                    <template v-for="level in tiers" :key="level.key + '-labels'" #[level.key+'-labels']>
                      <div class="price-pair">
                        <span v-for="input in inputs" :key="input.field">{{ input.label }}</span>
                      </div>
                    </template>
                    <template v-for="(level, index) in tiers" :key="level.key" #[level.key]="{ row, rowIndex }">
                      <div class="price-pair">
                        <SheetCell v-for="(input, offset) in inputs" :key="row.sku.id + level.key + input.field"
                          :row="rowIndex" :column="index * inputs.length + offset"
                          :columns="fieldCount" :rows="visible.length"
                          :value="row.prices[level.key][input.field]"
                          :label="row.sku.id + ' ' + level.label + input.label"
                          :dirty="row.prices[level.key][input.field] !== saved[row.sku.id][level.key][input.field]"
                          @write="fill(row, level.key, input.field, $event)" @move="move" />
                      </div>
                    </template>
                    <template #actions="{ row }">
                      <t-link size="small" theme="primary" :aria-label="'查看商品详情 ' + row.sku.id" @click="detail = row">详情</t-link>
                    </template>
                  </t-table>
                </div>
              </template>
            </AdminListLayout>
          </div>
        </Teleport>
      </main>
    </div>
    <t-drawer :visible="!!detail" :close-btn="true" header="商品详情" placement="right" :footer="false"
      size="min(620px, 100%)" @close="detail = undefined">
      <div v-if="detail" class="detail-view">
        <div class="detail-heading">
          <button type="button" class="thumb" aria-label="查看当前规格图片" @click="preview = detail">
            <img :src="picture(detail)" :alt="detail.product.name" />
          </button>
          <div class="identity">
            <strong>{{ detail.product.name }}</strong>
            <span>商品ID {{ detail.product.id }}</span>
          </div>
        </div>
        <section>
          <h2>商品属性</h2>
          <t-descriptions :column="1" bordered>
            <t-descriptions-item label="商品分类">{{ detail.product.category }}</t-descriptions-item>
            <t-descriptions-item label="材质">{{ detail.product.stone }}</t-descriptions-item>
            <t-descriptions-item label="表面工艺">{{ detail.product.craft }}</t-descriptions-item>
            <t-descriptions-item label="板材厚度">{{ detail.product.thickness }}</t-descriptions-item>
          </t-descriptions>
        </section>
        <section>
          <h2>规格属性</h2>
          <t-descriptions :column="1" bordered>
            <t-descriptions-item label="规格ID">{{ detail.sku.id }}</t-descriptions-item>
            <t-descriptions-item label="款式">{{ detail.sku.feature }}</t-descriptions-item>
            <t-descriptions-item label="尺寸">{{ detail.sku.size }} mm</t-descriptions-item>
          </t-descriptions>
        </section>
      </div>
    </t-drawer>
    <AdminMediaPreviewDialog :visible="!!preview" :header="preview?.sku.image ? '规格图片' : '商品首图'"
      @update:visible="v => { if (!v) preview = undefined }">
      <div v-if="preview" class="zdm-media-preview__group"><img :src="picture(preview)" :alt="preview.product.name" /></div>
    </AdminMediaPreviewDialog>
  </div>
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
.sheet-search { width: clamp(252px, 20vw, 348px); margin-right: 12px; }
.unsaved { color: var(--td-brand-color); margin-right: 8px; }
.grid-box { min-width: 0; contain: inline-size; font-variant-numeric: tabular-nums; }
.thumb { display: block; width: 44px; height: 44px; border: none; padding: 0;
  margin-inline: auto; border-radius: var(--td-radius-default); overflow: hidden; cursor: zoom-in;
  background: var(--td-bg-color-secondarycontainer); }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.identity { display: grid; gap: 2px; color: var(--td-text-color-primary); }
.grid-box :deep(.sheet-text) { font: var(--td-font-body-small); }
.grid-box .identity strong { font: var(--td-font-mark-small); }
.identity span { font: var(--td-font-body-small); color: var(--td-text-color-secondary); }
.number { margin-right: 4px; }
.price-pair {
  display: grid;
  grid-template-columns: minmax(48px, 1fr) minmax(0, 2fr);
  gap: var(--td-size-3);
  width: 100%;
}
.detail-heading { display: flex; align-items: center; gap: 18px; }
.detail-heading .thumb { width: 96px; height: 80px; margin: 0; }
.detail-heading .identity { gap: 8px; }
.detail-heading strong { font: var(--td-font-title-medium); }
.detail-view { display: grid; gap: 28px; }
.detail-view h2 { font: var(--td-font-title-medium); color: var(--td-text-color-primary); margin-bottom: 16px; }
@media(max-width: 1279px) {
  .sheet-search { width: 240px; margin-right: 4px; }
}
</style>
