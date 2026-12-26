<script setup lang="ts">
import { computed } from 'vue';
import PriceSourceToggle from '@/pages/finished-stock/management/components/PriceSourceToggle.vue';
import { levels, logMinute, yuan, type RecordRow } from './fixtures';
import Cover from './Cover.vue';

const props = defineProps<{ row: RecordRow }>();
const item = computed(() => props.row.items[0]);
const changes = computed(() => props.row.fields.map(i => ({
  field: levels[i], before: item.value.before[i], after: item.value.after[i],
})));
const sides = ['before', 'after'] as const;
const columns = [
  { colKey:'field', title:'价格项', minWidth:148 },
  { colKey:'before', title:'修改前（元）', minWidth:188 },
  { colKey:'after', title:'修改后（元）', minWidth:188 },
];
</script>

<template>
  <div class="pricing-detail">
    <div class="context">
      <div class="identity context-title">
        <Cover :row="row"/>
        <div>
          <div class="product-title">{{ row.name }}</div>
          <div class="meta">商品ID {{ row.productId }}</div>
        </div>
      </div>
      <div class="context-title">
        <div class="primary">{{ item.label }}</div>
        <div class="meta">{{ item.ref }}</div>
      </div>
      <div><span class="meta">操作人</span>{{ row.user }}</div>
      <div><span class="meta">操作时间</span>{{ logMinute(row.when) }}</div>
    </div>
    <div class="comparison">
      <t-table row-key="field" :data="changes" :columns="columns" table-layout="fixed">
        <template v-for="side of sides" :key="side" #[side]="{row: change}">
          <template v-if="change[side]">
            <div :class="side === 'after' && change.before?.amount !== change.after.amount ? 'accent' : 'primary'">
              {{ yuan(change[side].amount) }}
            </div>
            <div class="meta source-line">
              <span>系数 {{ change[side].rate.toFixed(2) }}</span>
              <PriceSourceToggle readonly :available="false" :source="change[side].source" />
            </div>
          </template>
          <span v-else class="muted">未定价</span>
        </template>
      </t-table>
    </div>
  </div>
</template>

<style scoped>
.source-line {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
}
</style>
