<template>
  <t-table
    size="small"
    :table-layout="total === undefined ? 'fixed' : 'auto'"
    row-key="specId"
    class="price-table"
    :data="lines"
    :columns="total === undefined ? columns : bundleColumns"
    :foot-data="total === undefined ? undefined : footer"
    :row-attributes="total === undefined ? undefined : rowAttributes"
    :empty="empty"
  >
    <template #item="{ row }">
      <div class="price-table__item" :class="{ 'ds-receipt-name': total !== undefined }" :title="row.product.name + ' · ' + specName(row.spec)">
        <span v-if="total !== undefined" class="ds-receipt-name-measure" aria-hidden="true">{{ row.product.name }}</span>
        <span>{{ row.product.name }}</span>
        <small>{{ specName(row.spec) }}</small>
      </div>
    </template>
    <template #unit="{ row }"><span class="number">{{ money(row.spec.cents) }}</span></template>
    <template #quantity="{ row }"><span class="number">{{ row.quantity }}</span></template>
    <template #amount="{ row }"><span class="number">{{ money(row.spec.cents * row.quantity) }}</span></template>
    <template #quantityTotal>
      <output class="number" :class="{ 'ds-total-empty': !lines.length }" aria-label="数量合计">{{ lines.length ? count : '-' }}</output>
    </template>
    <template #priceTotal>
      <output
        class="number"
        :class="lines.length ? 'bh-money' : 'ds-total-empty'"
        data-order-total
        aria-label="订单总价"
      >{{ lines.length && total !== undefined ? money(total) : '-' }}</output>
    </template>
  </t-table>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { money, specName, type OrderLine } from './model';
const props = withDefaults(defineProps<{ lines: OrderLine[]; empty?: string; total?: number }>(), {
  empty: '添加规格后显示价格明细',
});
const columns = [
  { colKey: 'item', title: '商品规格' },
  { colKey: 'unit', title: '单价', width: 98, align: 'right' as const },
  { colKey: 'quantity', title: '数量', width: 58, align: 'right' as const },
  { colKey: 'amount', title: '小计', width: 105, align: 'right' as const },
];
const bundleColumns = [
  { colKey: 'item', title: '商品名称' },
  { colKey: 'unit', title: '单价' },
  { colKey: 'quantity', title: '数量', foot: 'quantityTotal' },
  { colKey: 'amount', title: '小计', foot: 'priceTotal' },
];
const footer = [{ specId: 'total', item: '订单总价' }];
const rowAttributes = ({ type }: { type: 'body' | 'foot' }): Record<string, string> =>
  type === 'foot' ? { class: 'ds-receipt-total', 'aria-live': 'polite' } : {};
const count = computed(() => props.lines.reduce((sum, line) => sum + line.quantity, 0));
</script>
