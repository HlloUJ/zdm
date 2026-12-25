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
const products = computed(() => new Set(visible.value.map(row => row.product.id)));
const spans = computed(() => {
  const lengths = new Map<string, number>();
  for (const row of visible.value) lengths.set(row.product.id, (lengths.get(row.product.id) ?? 0) + 1);
  return lengths;
});
function mergeName({ col, row, rowIndex }: { col: { colKey: string }; row: SheetRow; rowIndex: number }) {
  if (col.colKey === 'product' && row.product.id !== visible.value[rowIndex - 1]?.product.id)
    return { rowspan: spans.value.get(row.product.id), colspan: 1 };
}
const fields = tiers.flatMap(tier => (['rate', 'amount'] as const).map(field => ({
  tier: tier.key, field, id: tier.key + '-' + field, label: tier.label + (field === 'rate' ? '系数' : '价格'),
})));
const dirty = computed(() => rows.value.filter(row =>
  fields.some(({ tier, field }) => saved.value[row.sku.id][tier][field] !== row.prices[tier][field])));
function save() {
  const pending = dirty.value;
  if (!pending.length) return MessagePlugin.info('没有需要保存的修改');
  for (const r of pending) saved.value[r.sku.id] = copyPrices(r.prices);
  MessagePlugin.success('已在预览中保存 ' + pending.length + ' 个规格的修改');
}
function move(row: number, column: number) {
  if (row < 0 || column < 0 || row >= visible.value.length || column >= fields.length) return;
  const target = board.value?.querySelector<HTMLElement>('[data-row="' + row + '"][data-field="' + column + '"]');
  if (!target) return;
  target.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function measure() {
  if (!sheetFrame.value) return;
  const rect = sheetFrame.value.getBoundingClientRect();
  narrow.value = rect.width < 1210;
  // Prefer complete rows, with the summary always reachable below the table.
  const available = Math.max(262, window.innerHeight - rect.top - (fullscreen.value ? 88 : 100));
  const head = sheetFrame.value.querySelector('thead')?.getBoundingClientRect().height || 78;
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
      colKey: level.key, title: level.label, align: 'center',
      children: fields.filter(c => c.tier === level.key).map(c => ({
        colKey: c.id, title: c.field === 'rate' ? '系数' : '价格', align: 'center',
        ...(c.field === 'rate' ? { width: small ? 60 : 88 } : { minWidth: small ? 78 : 100 }),
        attrs: ({ type }: { type: string }) => type === 'td' ? { style: { position: 'relative' } } : {},
      })),
    })),
    { colKey: 'actions', title: '操作', align: 'center', width: small ? 58 : 86 },
  ];
});

function changedScreen() {
  fullscreen.value = !!document.fullscreenElement;
  nextTick(measure);
}
async function toggle() {
  if (fullscreen.value) {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
    fullscreen.value = false;
  } else {
    fullscreen.value = true;
    if (document.fullscreenEnabled) {
      // In embedded file viewers the browser may allow only the in-page layout.
      await document.documentElement.requestFullscreen().catch(() => {});
    }
  }
  await nextTick();
  measure();
}
function escape(e: KeyboardEvent) {
  if (e.key !== 'Escape' || !fullscreen.value) return;
  e.preventDefault();
  void toggle();
}
let observer: ResizeObserver;
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  if (board.value) observer.observe(board.value);
  window.addEventListener('resize', measure);
  document.addEventListener('fullscreenchange', changedScreen);
  window.addEventListener('keydown', escape, true);
});
onUnmounted(() => {
  observer.disconnect();
  window.removeEventListener('resize', measure);
  document.removeEventListener('fullscreenchange', changedScreen);
  window.removeEventListener('keydown', escape, true);
});
</script>

<template>
  <div class="admin-layout">
    <AdminTopNav v-if="!fullscreen" inert />
    <div class="admin-shell">
      <AdminSideMenu v-if="!fullscreen" inert />
      <main class="page zdm-admin-responsive-page">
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
                      <strong>{{ row.product.name }}</strong>
                      <span>ID {{ row.product.id }}</span>
                    </div>
                  </template>
                  <template #spec="{ row }">
                    <div class="identity" :data-spec="row.sku.id">
                      <div>{{ row.sku.feature }} · {{ narrow ? row.sku.size.replaceAll(' ', '') : row.sku.size }} mm</div>
                      <span>ID {{ row.sku.id }}</span>
                    </div>
                  </template>
                  <template #cost="{ row }"><span class="number">{{ display(row.sku.cost) }}</span></template>
                  <template #guide="{ row }"><span class="number">{{ display(row.guide) }}</span></template>
                  <template v-for="(field, i) in fields" :key="field.id" #[field.id]="{ row, rowIndex }">
                    <SheetCell :key="row.sku.id + field.id" :row="rowIndex" :column="i"
                      :columns="fields.length" :rows="visible.length"
                      :value="row.prices[field.tier][field.field]"
                      :label="row.sku.id + ' ' + field.label"
                      :dirty="row.prices[field.tier][field.field] !== saved[row.sku.id][field.tier][field.field]"
                      @write="fill(row, field.tier, field.field, $event)" @move="move" />
                  </template>
                  <template #actions="{ row }">
                    <t-link theme="primary" :aria-label="'查看商品详情 ' + row.sku.id" @click="detail = row">详情</t-link>
                  </template>
                </t-table>
              </div>
              <div class="sheet-info">
                <span>共 {{ products.size }} 个商品，{{ visible.length }} 个规格</span>
                <div class="key"><span class="sample"></span>未填写<span class="unit">价格单位　元</span></div>
              </div>
            </template>
          </AdminListLayout>
        </div>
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
.identity strong { font: var(--td-font-mark-medium); }
.identity span, .sheet-info { font: var(--td-font-body-small); color: var(--td-text-color-secondary); }
.number { margin-right: 4px; }
.sheet-info, .key, .detail-heading { display: flex; align-items: center; }
.sheet-info { justify-content: space-between; margin-top: 18px; }
.key { gap: 8px; }
.sample { width: 14px; height: 14px; border: 1px solid var(--td-error-color); }
.unit { margin-left: 18px; }
.detail-heading { gap: 18px; }
.detail-heading .thumb { width: 96px; height: 80px; margin: 0; }
.detail-heading .identity { gap: 8px; }
.detail-heading strong { font: var(--td-font-title-medium); }
.detail-view { display: grid; gap: 28px; }
.detail-view h2 { font: var(--td-font-title-medium); color: var(--td-text-color-primary); margin-bottom: 16px; }
@media(max-width: 1279px) {
  .sheet-search { width: 240px; margin-right: 4px; }
}
</style>
