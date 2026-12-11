<template>
  <t-table
    size="small"
    table-layout="fixed"
    row-key="id"
    class="price-table"
    :data="lines"
    :columns="columns"
  >
    <template #item="{ row }">
      <div class="price-table__item">
        <div class="price-table__name">
          <span :title="row.name">{{ row.name }}</span>
          <t-tag v-if="!row.specId" size="small" variant="light">手动添加</t-tag>
          <t-tag v-if="row.customized" size="small" variant="light" theme="primary">定制</t-tag>
        </div>
        <small>{{ row.specification || row.kind }}</small>
        <small v-if="row.customized && row.customizationNote?.trim()" class="price-table__note">
          {{ row.customizationNote.trim() }}
        </small>
      </div>
    </template>
    <template #unit="{ row }"><span class="number">{{ money(row.cents) }}</span></template>
    <template #quantity="{ row }"><span class="number">{{ row.quantity }}<template v-if="row.unit"> {{ row.unit }}</template></span></template>
    <template #amount="{ row }"><span class="number">{{ money(row.cents * row.quantity) }}</span></template>
  </t-table>
</template>

<script setup lang="ts">
import { money, type OrderLine } from './model';
defineProps<{ lines: OrderLine[] }>();
const columns = [
  { colKey: 'item', title: '商品规格' },
  { colKey: 'unit', title: '单价', width: 98, align: 'right' as const },
  { colKey: 'quantity', title: '数量', width: 58, align: 'right' as const },
  { colKey: 'amount', title: '小计', width: 105, align: 'right' as const },
];
</script>
