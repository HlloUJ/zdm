<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import type { TableProps } from 'tdesign-vue-next';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import type { Item } from './costRows';
import RecordName from './RecordName.vue';
import SpecName from './SpecName.vue';
import CostInput from './CostInput.vue';

const props = defineProps<{ rows: Item[]; slab: boolean; readonly: boolean; empty: string }>();
const emit = defineEmits<{ write: [item: Item, amount: string]; detail: [item: Item] }>();
const frame = ref<HTMLElement>();
const columns = computed<TableProps['columns']>(() => [
  { colKey: 'name', title: props.slab ? '大板名称 / 商品ID' : '商品名称 / 商品ID', width: '26%', className: 'sheet-text' },
  { colKey: 'spec', title: props.slab ? '大板编号 / 尺寸' : '销售规格 / 规格ID', width: '22%', className: 'sheet-text' },
  { colKey: 'price', title: '成本价（元）', align: 'center', width: '17%', className: 'sheet-text' },
  { colKey: 'actor', title: '最后修改人', width: '11%', className: 'sheet-text' },
  { colKey: 'time', title: '最后修改时间', className: 'sheet-text' },
  { colKey: 'actions', title: '操作', align: 'center', width: 72, className: 'sheet-text' },
]);
function focus(index: number) {
  const item = props.rows[index];
  if (!item) return;
  const cell = frame.value?.querySelector<HTMLElement>('[data-cost-key="' + item.id + '"] [role=textbox]');
  cell?.focus({ preventScroll: true });
  cell?.scrollIntoView({ block: 'nearest',inline: 'nearest' });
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
    if (box.scrollHeight <= box.clientHeight) return;
    const top = box.getBoundingClientRect().top;
    const available = box.clientHeight;
    const lines = box.querySelectorAll('tbody tr');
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
}
watch(() => props.rows, reset, { flush: 'post' });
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
  <div ref="frame" class="grid-box cost-grid">
    <div v-if="!rows.length" class="cost-empty" role="status">{{ empty }}</div>
    <t-table v-else row-key="id" :data="rows" :columns="columns" table-layout="fixed"
      :bordered="false" size="small" hover class="purchase-lines">
      <template #name="{ row }"><RecordName :item="row" /></template>
      <template #spec="{ row }"><SpecName :item="row" :slab="slab" /></template>
      <template #price="{ row, rowIndex }">
        <CostInput :item="row" :index="rowIndex" :total="rows.length" :readonly="readonly"
          @move="focus" @write="(item,value) => emit('write',item,value)" />
      </template>
      <template #actor="{ row }"><span class="secondary">{{ row.actor || '—' }}</span></template>
      <template #time="{ row }"><span class="secondary">{{ row.time || '—' }}</span></template>
      <template #actions="{ row }">
        <t-link size="small" :theme="buttonTheme('view')" hover="color" :aria-label="'查看商品详情 ' + row.id"
          @click="emit('detail', row)">详情</t-link>
      </template>
    </t-table>
  </div>
</template>
