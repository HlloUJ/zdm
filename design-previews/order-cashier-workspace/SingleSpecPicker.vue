<template>
  <t-radio-group v-model="selected" class="spec-table-group" aria-label="选择规格">
    <t-table size="small" row-key="id" :data="product.specs" :columns="columns" :row-attributes="rowAttributes">
      <template #pick="{ row }">
        <div class="spec-card__controls">
          <DragMoveIcon v-if="remaining(row) > 0" class="ds-grip" aria-hidden="true" />
          <t-radio :value="row.id" :disabled="remaining(row) <= 0" :aria-label="specName(row)" />
        </div>
      </template>
      <template #spec="{ row }"><span :class="{ 'chosen-spec': selected === row.id }">{{ specName(row) }}</span></template>
      <template #stock="{ row }"><span :class="{ 'sold-out': row.stock === 0 }">{{ stockLabel(row) }}</span></template>
      <template #price="{ row }"><span class="number">{{ money(row.cents) }}</span></template>
    </t-table>
  </t-radio-group>
</template>

<script setup lang="ts">
import { DragMoveIcon } from 'tdesign-icons-vue-next';
import { money, specName, stockLabel, type Product, type Spec } from './model';

const props = defineProps<{ product: Product; remaining: (item: Spec) => number }>();
const selected = defineModel<string | null>({ required: true });
const emit = defineEmits<{ 'drag-start': [event: DragEvent, spec: Spec]; 'drag-end': [] }>();

const columns = [
  { colKey: 'pick', title: '选择', width: 72 },
  { colKey: 'spec', title: '规格' },
  { colKey: 'stock', title: '库存', width: 96 },
  { colKey: 'price', title: '单价', width: 132, align: 'right' as const },
];
const rowAttributes = ({ row }: { row: Spec }) => {
  const available = props.remaining(row) > 0;
  return {
    class: 'spec-card',
    'data-catalog-spec': row.id,
    draggable: available,
    title: available ? '拖到已选商品区可加入' : undefined,
    onDragstart: (event: DragEvent) => emit('drag-start', event, row),
    onDragend: () => emit('drag-end'),
  };
};
</script>
