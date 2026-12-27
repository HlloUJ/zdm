<script setup lang="ts">
import PriceSourceToggle from '@/pages/finished-stock/management/components/PriceSourceToggle.vue';
import { logMinute, logRate, yuan, type PricingLogDetail } from '@/services/catalogPricingLogs';
import LogSubject from './LogSubject.vue';

defineProps<{ row: PricingLogDetail; photo?: string; cost?: boolean }>();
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
      <LogSubject class="context-title" :row="row" :photo="photo" detail />
      <div class="context-title">
        <div class="primary">{{ row.skuId == null ? row.serialNo || '—' : row.label || '未记录' }}</div>
        <div class="meta">{{ row.skuId == null ? row.label || '尺寸未记录' : '规格ID ' + row.skuId }}</div>
      </div>
      <div><span class="meta">操作人</span>{{ row.operatorName }}</div>
      <div><span class="meta">操作时间</span>{{ logMinute(row.operatedAt) }}</div>
    </div>
    <div class="comparison">
      <t-table row-key="field" :data="row.changes" :columns="columns" table-layout="fixed">
        <template v-for="side of sides" :key="side" #[side]="{row: change}">
          <template v-if="change[side]">
            <div :class="side === 'after' && change.before?.amount !== change.after.amount ? 'accent' : 'primary'">
              {{ yuan(change[side].amount) }}
            </div>
            <div v-if="!cost" class="meta source-line">
              <span>系数 {{ logRate(change[side].rate) }}</span>
              <PriceSourceToggle v-if="change[side].source" readonly :available="false" :source="change[side].source" />
              <span v-else>来源未记录</span>
            </div>
          </template>
          <span v-else class="muted">{{ cost ? '未填写' : '未定价' }}</span>
        </template>
      </t-table>
    </div>
  </div>
</template>

<style scoped>
.pricing-detail {
  display:grid; grid-template-columns:minmax(0,1fr); gap:var(--td-comp-margin-xxl);
  font-variant-numeric:tabular-nums; min-width:0; color:var(--td-text-color-primary);
}
.context {
  display:flex; align-items:center; flex-wrap:wrap; gap:var(--td-comp-margin-xxl) 5%;
  padding-bottom:var(--td-comp-paddingTB-l); border-bottom:1px solid var(--td-component-stroke);
}
.context-title { margin-inline-end:auto; --picture:52px; }
.primary { color:var(--td-text-color-primary); font:var(--td-font-mark-medium); }
.meta { display:block; margin-top:2px; color:var(--td-text-color-secondary); font:var(--td-font-body-small); }
.context .meta { margin-block:0 4px; }
.context-title .meta { margin-block:4px 0; }
.accent { color:var(--td-brand-color); font:var(--td-font-mark-medium); }
.muted { color:var(--td-text-color-secondary); }
.comparison { overflow:auto; }
@media (max-width:1024px) { .context { gap:var(--td-comp-margin-l); } }
.source-line {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-s);
}
</style>
