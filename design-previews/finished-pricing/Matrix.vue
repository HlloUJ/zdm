<script setup lang="ts">
import { computed } from 'vue';
import PriceField from './PriceField.vue';
import Photo from './Photo.vue';
import { levels, money, unfilled, type Spec } from './fixtures';

const props = defineProps<{
  rows: Spec[]; all: Spec[]; coefficient: boolean; compare?: boolean;
}>();
defineEmits<{ zoom: [item: Spec['style']] }>();
const columns = computed(() => [
  { colKey: 'style', title: '桌架款式', width: 156, fixed: 'left' },
  { colKey: 'size', title: '尺寸 (mm)', width: 148, fixed: 'left' },
  { colKey: 'quantity', title: '数量', align: 'right', width: 62 },
  { colKey: 'cost', title: '成本价', align: 'right', width: 110 },
  ...levels.map(level => ({ colKey: level.key, title: level.label, align: 'center', minWidth: props.coefficient ? 216 : 150 })),
]);
const tableRows = computed(() => props.rows.map(row => {
  const peers = props.all.filter(item => item.style.id === row.style.id && !item.pending);
  const nearest = peers.sort((a, b) => Math.abs(a.id - row.id) - Math.abs(b.id - row.id))[0];
  return { ...row, peer: props.compare && row.pending ? nearest : undefined };
}));
function merge({ col, rowIndex }: { col: { colKey: string }; rowIndex: number }) {
  if (col.colKey !== 'style') return;
  const group = props.rows[rowIndex].style.id;
  if (props.rows[rowIndex - 1]?.style.id === group) return;
  return { rowspan: props.rows.filter(r => r.style.id === group).length, colspan: 1 };
}
</script>

<template>
  <t-table row-key="id" class="spec-matrix" :columns="columns" :data="tableRows" :rowspan-and-colspan="merge"
    :table-content-width="coefficient ? 'max(100%, 1130px)' : 'max(100%, 934px)'" size="small" bordered hover
    :max-height="compare ? 'max(423px, calc(100dvh - 490px - var(--review-height, 0px)))' : 'max(314px, calc(100dvh - 489px - var(--review-height, 0px)))'">
    <template #style="{ row }">
      <div class="matrix-photo">
        <Photo :item="row.style" @zoom="$emit('zoom', $event)" />
        <span>{{ row.style.name }}</span>
      </div>
    </template>
    <template #size="{ row }">
      <div class="sku-size">
        <span>{{ row.size }}</span>
        <t-tag v-if="row.pending && !compare" size="small" variant="light" :theme="unfilled(row) ? 'warning' : 'success'">
          {{ unfilled(row) ? '待定价' : '已补齐' }}
        </t-tag>
      </div>
      <div v-if="row.peer" class="peer">参考 {{ row.peer.size }}</div>
    </template>
    <template #quantity="{ row }">
      <div class="numeric">{{ row.quantity }}</div>
      <div v-if="row.peer" class="peer">{{ row.peer.quantity }}</div>
    </template>
    <template #cost="{ row }">
      <div class="numeric cost">{{ money(row.cost) }}</div>
      <div v-if="row.peer" class="peer">{{ money(row.peer.cost) }}</div>
    </template>
    <template v-for="level of levels" :key="level.key" #[level.key]="{ row }">
      <div class="cell">
        <PriceField :row="row" :level="level" :coefficient="coefficient" :focus-missing="compare" />
        <div v-if="row.peer" class="peer">{{ money(row.peer.prices[level.key].amount) }}</div>
      </div>
    </template>
  </t-table>
</template>

<style scoped>
.spec-matrix { font-variant-numeric: tabular-nums; }
.matrix-photo { display: grid; justify-items: center; gap: 8px; padding-block: 8px; }
.matrix-photo .price-photo { width: 108px; height: 78px; }
.matrix-photo span, .cost { font: var(--td-font-mark-medium); color: var(--td-text-color-primary); }
.sku-size { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; min-height: 32px; }
.cell { padding: 5px 4px; }
.numeric { display: flex; align-items: center; justify-content: flex-end; min-height: 32px; }
.peer { margin-top: 8px; color: var(--td-text-color-secondary); font: var(--td-font-body-small); white-space: nowrap; }
</style>
