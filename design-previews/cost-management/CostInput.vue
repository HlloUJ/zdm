<script setup lang="ts">
import { computed } from 'vue';
import SheetCell from '@/pages/finished-stock/pricing/SheetCell.vue';
import { labelOf, type Item } from './sample';
const props = defineProps<{ item: Item; index: number; total: number }>();
const emit = defineEmits<{ move: [index: number]; write: [item: Item, amount: string] }>();
const label = computed(() => [props.item.name, labelOf(props.item), '成本价'].join(' '));
function leave() {
  if (props.item.value === '' && props.item.saved !== '') emit('write', props.item, props.item.saved);
}
</script>
<template>
  <div class="price-pair cost-cell" :data-cost-key="item.key">
    <SheetCell :key="item.key" :row="index" :column="0" :rows="total" :columns="1"
      :label="label" hint="请输入成本价" :value="item.value" :dirty="item.saved !== item.value"
      @write="emit('write', item, $event)" @leave="leave" @move="emit('move', $event)" />
  </div>
</template>
