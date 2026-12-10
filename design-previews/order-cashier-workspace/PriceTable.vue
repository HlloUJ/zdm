<template>
  <t-table
    size="small"
    table-layout="fixed"
    row-key="specId"
    class="price-table"
    :data="lines"
    :columns="columns"
    :empty="empty"
  >
    <template #item="{ row }">
      <div class="price-table__item" :title="row.product.name + ' · ' + specName(row.spec)">
        <span>{{ row.product.name }}</span>
        <small>{{ specName(row.spec) }}</small>
      </div>
    </template>
    <template #unit="{ row }"><span class="number">{{ money(row.spec.cents) }}</span></template>
    <template #quantity="{ row }"><span class="number">{{ row.quantity }}</span></template>
    <template #amount="{ row }"><span class="number">{{ money(row.spec.cents * row.quantity) }}</span></template>
  </t-table>
</template>

<script setup lang="ts">
import { money, specName, type OrderLine } from './model';
withDefaults(defineProps<{ lines: OrderLine[]; empty?: string }>(), { empty: '添加规格后显示价格明细' });
const columns = [
  { colKey: 'item', title: '商品规格' },
  { colKey: 'unit', title: '单价', width: 98, align: 'right' as const },
  { colKey: 'quantity', title: '数量', width: 58, align: 'right' as const },
  { colKey: 'amount', title: '小计', width: 105, align: 'right' as const },
];
</script>
