<script setup lang="ts">
import { computed, ref } from 'vue';
import { levels, money, styles, sizes, type Spec, type Level } from './fixtures';
import PriceField from './PriceField.vue';
import Photo from './Photo.vue';

const props = defineProps<{ rows: Spec[]; coefficient: boolean }>();
defineEmits<{ zoom: [item: Spec['style']] }>();
const choice = ref<Level['key']>('a');
const level = computed(() => levels.find(l => l.key === choice.value)!);
const columns = [
  { colKey: 'dimension', title: '尺寸 (mm)', fixed: 'left', width: 160 },
  ...styles.map(s => ({ colKey: 'group' + s.id, title: 'group' + s.id + '-title', align: 'center', minWidth: 244 })),
];
const matrix = computed(() => sizes.map(size => ({
  size, variants: styles.map(s => props.rows.find(r => r.size === size && r.style.id === s.id)!),
})));
</script>
<template>
  <div class="tier-line">
    <t-radio-group v-model="choice" variant="default-filled">
      <t-radio-button v-for="item in levels" :key="item.key" :value="item.key">{{ item.label }}</t-radio-button>
    </t-radio-group>
    <span>跟随配置的系数为 {{ level.factor.toFixed(2) }}</span>
  </div>
  <t-table row-key="size" class="cross-table" :columns="columns" :data="matrix" bordered hover size="small" table-content-width="max(100%, 910px)">
    <template #dimension="{ row }"><span class="dimension">{{ row.size }}</span></template>
    <template v-for="item in styles" :key="'heading'+item.id" #[`group${item.id}-title`]>
      <div class="cell-title">
        <Photo :item="item" @zoom="$emit('zoom', $event)" />
        <span>{{ item.name }}</span>
      </div>
    </template>
    <template v-for="item in styles" :key="item.id" #[`group${item.id}`]="{ row }">
      <div class="entry">
        <PriceField :row="row.variants[item.id]" :level="level" :coefficient="coefficient" />
        <div class="basis"><span>成本价 {{ money(row.variants[item.id].cost) }}</span><span>数量 {{ row.variants[item.id].quantity }}</span></div>
      </div>
    </template>
  </t-table>
</template>
<style scoped>
.tier-line { display: flex; gap: 16px; align-items: center; margin-bottom: 20px; }
.cell-title { display: flex; gap: 14px; align-items: center; justify-content: center; padding-block: 6px; }
.cell-title .price-photo { width: 74px; height: 56px; }
.dimension, .cell-title span { font: var(--td-font-mark-medium); color: var(--td-text-color-primary); }
.entry { margin: 6px auto; max-width: 260px; display: grid; gap: 7px; }
.basis { display: flex; justify-content: space-between; color: var(--td-text-color-secondary); font: var(--td-font-body-small); }
.cross-table { font-variant-numeric: tabular-nums; }
@media(max-height: 860px) {
  .cell-title .price-photo { width: 58px; height: 44px; }
  .cell-title { padding-block: 0; }
  .entry { margin-block: 0; gap: 4px; }
  .tier-line { margin-bottom: 12px; }
}
</style>
