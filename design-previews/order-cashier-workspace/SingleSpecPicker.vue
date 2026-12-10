<template>
  <t-radio-group v-if="mode === 'inline'" v-model="selected" class="spec-table-group" aria-label="选择规格">
    <t-table size="small" row-key="id" :data="product.specs" :columns="columns">
      <template #pick="{ row }">
        <t-radio :value="row.id" :disabled="remaining(row) === 0" :aria-label="specName(row)" />
      </template>
      <template #spec="{ row }"><span :class="{ 'chosen-spec': selected === row.id }">{{ specName(row) }}</span></template>
      <template #stock="{ row }"><span :class="{ 'sold-out': row.stock === 0 }">{{ stockLabel(row) }}</span></template>
      <template #price="{ row }"><span class="number">{{ money(row.cents) }}</span></template>
    </t-table>
  </t-radio-group>

  <t-radio-group v-else-if="mode === 'column'" v-model="selected" class="spec-option-list" aria-label="选择规格">
    <div
      v-for="item in product.specs"
      :key="item.id"
      class="spec-option"
      :class="{ 'spec-option--chosen': selected === item.id }"
    >
      <div class="spec-option__main">
        <t-radio :value="item.id" :disabled="remaining(item) === 0">{{ specName(item) }}</t-radio>
        <span class="number">{{ money(item.cents) }}</span>
      </div>
      <span class="spec-option__stock" :class="{ 'sold-out': item.stock === 0 }">
        {{ item.stock && remaining(item) === 0 ? '已达库存上限' : item.stock ? '库存 ' + item.stock : stockLabel(item) }}
      </span>
    </div>
  </t-radio-group>

  <t-select
    v-else
    v-model="selected"
    :placeholder="controlPlaceholder('规格', 'select')"
    :options="product.specs.map((item) => ({
      value: item.id,
      disabled: remaining(item) === 0,
      label: specName(item) + ' · ' + money(item.cents) + (item.stock === 0 ? ' · 已售完' : ''),
    }))"
    aria-label="选择规格"
  />
</template>

<script setup lang="ts">
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { money, specName, stockLabel, type Product, type Spec } from './model';

defineProps<{ product: Product; mode: 'inline' | 'column' | 'drop'; remaining: (item: Spec) => number }>();
const selected = defineModel<string | null>({ required: true });
const columns = [
  { colKey: 'pick', title: '选择', width: 64 },
  { colKey: 'spec', title: '规格' },
  { colKey: 'stock', title: '库存', width: 96 },
  { colKey: 'price', title: '单价', width: 132, align: 'right' as const },
];
</script>
