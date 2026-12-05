<template>
  <t-table
    v-if="removed.length"
    row-key="skuId"
    :data="removed"
    :columns="columns"
    bordered
    size="small"
    aria-label="供应链已删除的规格"
  >
    <template #spec="{ row }">
      <t-space align="center" break-line>
        <t-tag theme="warning" variant="light">供应链已删除</t-tag>
        <span>{{ row.snapshot?.variant.variantLabel || row.skuId }}</span>
      </t-space>
      <div v-for="(value, key) in row.snapshot?.variant.salesAttributes" :key="key">
        {{ row.snapshot?.attributeNames?.[key] || key }}　{{ value || '—' }}
      </div>
    </template>
    <template #prices="{ row }">
      <div v-if="!store">成本价　{{ money(row.snapshot?.variant.costPrice) }}</div>
      <div>指导价　{{ money(row.snapshot?.guide?.price) }}</div>
      <div v-for="(tier, index) in row.snapshot?.tiers" :key="index">
        {{ tier.storeLevelName || '层级价' }}　{{ money(tier.price) }}
      </div>
      <div v-if="store">本店售价　{{ money(row.snapshot?.variant.salePrice) }}</div>
    </template>
    <template #action="{ row }">
      <t-popconfirm content="确认从本端删除这条规格？" @confirm="emit('remove', row.skuId)">
        <t-link theme="danger" :disabled="busy">删除</t-link>
      </t-popconfirm>
    </template>
  </t-table>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { CatalogSpecTask } from '@/services/catalogSpecChanges';

const props = defineProps<{ tasks?: CatalogSpecTask[]; store?: boolean; busy?: boolean }>();
const emit = defineEmits<{ remove: [skuId: number] }>();
const removed = computed(() => props.tasks?.filter((task) => task.state === 'removed') ?? []);
const columns = [
  { colKey: 'spec', title: '原规格' },
  { colKey: 'prices', title: '原价格' },
  { colKey: 'action', title: '操作', width: 80 },
];
const money = (price?: number | null) => price == null ? '—' : Number(price).toFixed(2);
</script>
