<template>
  <section class="batch-picker" aria-label="多规格录入">
    <t-table size="small" row-key="id" :columns="columns" :data="product.specs">
      <template #spec="{ row }">{{ specName(row) }}</template>
      <template #stock="{ row }"><span :class="{ 'sold-out': row.stock === 0 }">{{ stockLabel(row) }}</span></template>
      <template #price="{ row }"><span class="number">{{ money(row.cents) }}</span></template>
      <template #quantity="{ row }">
        <t-input-number
          size="small"
          class="batch-quantity"
          :value="quantities[row.id] || 0"
          :min="0"
          :max="remaining(row)"
          :step="1"
          :decimal-places="0"
          :disabled="remaining(row) === 0"
          align="center"
          :aria-label="specName(row) + ' 本次数量'"
          @change="(value: string | number) => change(row, value)"
        />
      </template>
    </t-table>
    <footer class="batch-picker__footer">
      <span class="minor">本次小计 <strong class="number">{{ money(total) }}</strong></span>
      <t-button :disabled="!pending.length" @click="add">
        <template #icon><AddIcon /></template>{{ pending.length ? '加入 ' + pending.length + ' 个规格' : '加入已选商品' }}
      </t-button>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { AddIcon } from 'tdesign-icons-vue-next';
import { money, specName, stockLabel, type Product, type Selection, type Spec } from './model';

const props = defineProps<{ product: Product; remaining: (item: Spec) => number }>();
const quantities = defineModel<Record<string, number>>({ required: true });
const emit = defineEmits<{ add: [selections: Selection[]] }>();
const columns = [
  { colKey: 'spec', title: '规格' },
  { colKey: 'stock', title: '库存', width: 80 },
  { colKey: 'price', title: '单价', align: 'right' as const, width: 116 },
  { colKey: 'quantity', title: '本次数量', align: 'right' as const, width: 122 },
];
const pending = computed(() => props.product.specs.flatMap((item) => {
  const quantity = Math.min(props.remaining(item), quantities.value[item.id] || 0);
  return quantity > 0 ? [{ spec: item, quantity }] : [];
}));
const total = computed(() => pending.value.reduce((sum, { spec, quantity }) => sum + spec.cents * quantity, 0));

function change(item: Spec, value: string | number) {
  const quantity = Number(value);
  if (!Number.isInteger(quantity)) return;
  quantities.value = { ...quantities.value, [item.id]: Math.max(0, Math.min(props.remaining(item), quantity)) };
}
function add() {
  emit('add', pending.value.map(({ spec, quantity }) => ({ specId: spec.id, quantity })));
  quantities.value = {};
}
</script>
