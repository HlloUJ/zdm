<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted, nextTick } from 'vue';
import { ChevronRightIcon } from 'tdesign-icons-vue-next';
import { grouped, formatTime, type Item } from './sample';
import RecordName from './RecordName.vue';
import SpecName from './SpecName.vue';
import Photo from './Photo.vue';
import CostInput from './CostInput.vue';

const props = defineProps<{ plan: number; rows: Item[]; slab: boolean }>();
const emit = defineEmits<{ write: [item: Item, amount: string] }>();
const groups = computed(() => grouped(props.rows));
const product = ref('');
const current = computed(() => groups.value.find(g => g.item.group === product.value) ?? groups.value[0]);
const frame = ref<HTMLElement>();
const groupedTable = computed(() => props.plan === 2);
const objectTitle = computed(() => props.slab ? '大板编号 / 尺寸' : '销售规格 / 规格ID');
const nameTitle = computed(() => props.slab ? (groupedTable.value ? '大板名称 / 荒料编号' : '大板名称 / 商品ID') : '商品名称 / 商品ID');
const columns = computed(() => [
  { colKey: 'name', title: nameTitle.value, width: groupedTable.value ? '30%' : '29%' },
  { colKey: 'spec', title: objectTitle.value, width: '24%' },
  { colKey: 'price', title: '成本价（元）', align: 'center', width: '20%' },
  ...(groupedTable.value
    ? [{ colKey: 'edit', title: '最后修改' }]
    : [{ colKey: 'actor', title: '最后修改人', width: '11%' }, { colKey: 'time', title: '最后修改时间' }]),
].map(col => ({ ...col, className: 'sheet-text' })));
const spans = computed(() => new Map(groups.value.map(g => [g.item.key, g.rows.length])));
function span({ row, col }: { row: Item; col: { colKey: string } }) {
  if (col.colKey === 'name' && spans.value.has(row.key)) return { rowspan: spans.value.get(row.key) };
}
const activeRows = computed(() => props.plan === 5 ? current.value?.rows ?? [] : props.rows);
const indexes = computed(() => new Map(activeRows.value.map((item, i) => [item.key, i])));
function editor(item: Item) {
  return { item, index: indexes.value.get(item.key) ?? 0, total: activeRows.value.length,
    onMove: focus, onWrite: (target: Item, value: string) => emit('write', target, value) };
}
function focus(index: number) {
  const item = activeRows.value[index];
  if (!item) return;
  const cell = frame.value?.querySelector<HTMLElement>('[data-cost-key="' + item.key + '"] [role=textbox]');
  cell?.focus({ preventScroll: true });
  cell?.scrollIntoView({ block: 'nearest',inline: 'nearest' });
}
function choose(group: string) {
  product.value = group;
  nextTick(() => frame.value?.querySelector('.spec-list')?.scrollTo(0,0));
}
// End on a complete row if the paging bar would cover only a small slice of the next.
let measureFrame = 0;
let observer: ResizeObserver;
function fit() {
  cancelAnimationFrame(measureFrame);
  measureFrame = requestAnimationFrame(() => {
    const box = frame.value;
    if (!box) return;
    box.style.removeProperty('--visible-height');
    if (props.plan === 5 || box.scrollHeight <= box.clientHeight) return;
    const top = box.getBoundingClientRect().top;
    const available = box.clientHeight;
    const lines = box.querySelectorAll('tbody tr,.matrix-line,.module-block');
    let end = 0;
    for (const line of lines) {
      const y = Math.round(line.getBoundingClientRect().bottom - top + box.scrollTop);
      if (y > available) break;
      end = y;
    }
    if (end > 300 && available - end < 96) box.style.setProperty('--visible-height', end + 'px');
  });
}
function reset() {
  fit();
  frame.value?.scrollTo(0,0);
  frame.value?.querySelector('.item-list')?.scrollTo(0,0);
  if (!groups.value.some(g => g.item.group === product.value)) product.value = '';
}
watch([() => props.plan, () => props.rows], reset, { flush: 'post' });
onMounted(() => {
  reset();
  observer = new ResizeObserver(fit);
  if (frame.value?.parentElement) observer.observe(frame.value.parentElement);
  window.addEventListener('resize', fit);
});
onUnmounted(() => {
  cancelAnimationFrame(measureFrame);
  observer.disconnect();
  window.removeEventListener('resize', fit);
});
</script>
<template>
  <div ref="frame" class="grid-box cost-grid" :data-plan="plan" :class="{ 'is-slab': slab }">
    <div v-if="!rows.length" class="cost-empty">没有符合条件的{{ slab ? '大板' : '规格' }}</div>
    <t-table v-else-if="plan <= 2" :key="plan" row-key="key" :data="rows" :columns="columns"
      :rowspan-and-colspan="groupedTable ? span : undefined" table-layout="fixed"
      :bordered="false" size="small" hover :class="['purchase-lines', { merged: groupedTable }]">
      <template #name="{ row }">
        <RecordName :item="row" :group="groupedTable" />
      </template>
      <template #spec="{ row }"><SpecName :item="row" :with-id="groupedTable" /></template>
      <template #price="{ row }"><CostInput v-bind="editor(row)" /></template>
      <template #actor="{ row }"><span class="secondary">{{ row.actor || '—' }}</span></template>
      <template #time="{ row }"><span class="secondary">{{ row.time || '—' }}</span></template>
      <template #edit="{ row }">
        <div class="last-change secondary" v-if="row.actor">
          <span>{{ row.actor }}</span><span class="meta">{{ row.time }}</span>
        </div>
        <span class="meta" v-else>—</span>
      </template>
    </t-table>

    <div v-else-if="plan === 3" class="matrix">
      <div class="matrix-head list-head">
        <span>{{ slab ? '大板名称 / 荒料编号' : '商品名称 / 商品ID' }}</span>
        <span>{{ slab ? '大板编号、尺寸与成本价（元）' : '销售规格与成本价（元）' }}</span>
      </div>
      <div class="matrix-line" v-for="g in groups" :key="g.item.group">
        <RecordName :item="g.item" group />
        <div class="matrix-inputs">
          <div class="matrix-option" v-for="item in g.rows" :key="item.key">
            <SpecName :item="item" with-id />
            <CostInput v-bind="editor(item)" />
            <span class="meta audit" :title="item.time" v-if="item.actor">{{ item.actor }}　{{ formatTime(item) }}</span>
            <span v-else class="meta audit">—</span>
          </div>
        </div>
      </div>
    </div>

    <div v-else-if="plan === 4" class="modules-view">
      <section class="module-block" v-for="g in groups" :key="g.item.group">
        <div class="module-top">
          <RecordName :item="g.item" group />
          <span class="secondary">成本价（元）</span>
        </div>
        <div class="module-row" v-for="item in g.rows" :key="item.key">
          <SpecName :item="item" with-id />
          <div class="audit meta" v-if="item.actor" :title="item.time">{{ item.actor }}<br>{{ formatTime(item) }}</div>
          <div class="audit meta" v-else>—</div>
          <CostInput v-bind="editor(item)" />
        </div>
      </section>
    </div>

    <div v-else-if="current" class="master">
      <div class="item-list" aria-label="选择商品">
        <button type="button" v-for="g in groups" :key="g.item.group" :aria-pressed="current.item.group === g.item.group"
          @click="choose(g.item.group)">
          <RecordName :item="g.item" group />
          <ChevronRightIcon />
        </button>
      </div>
      <section class="spec-list">
        <div class="item-intro">
          <Photo :item="current.item" />
          <div>
            <h2>{{ current.item.name }}</h2>
            <p class="secondary">{{ current.item.reference }}</p>
            <p class="meta">{{ slab ? current.rows.length + ' 片大板' : current.rows.length + ' 个销售规格' }}</p>
          </div>
        </div>
        <div class="spec-line list-head">
          <span>{{ objectTitle }}</span><span>最后修改</span><span>成本价（元）</span>
        </div>
        <div v-for="item in current.rows" class="spec-line focus-row" :key="item.key">
          <SpecName :item="item" with-id />
          <div v-if="item.actor" class="label-stack"><span>{{ item.actor }}</span><span class="meta">{{ item.time }}</span></div>
          <span v-else class="meta">—</span>
          <CostInput v-bind="editor(item)" />
        </div>
      </section>
    </div>
  </div>
</template>
