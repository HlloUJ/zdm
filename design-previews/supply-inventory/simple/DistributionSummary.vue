<script setup lang="ts">
import { BuildingIcon, LayersIcon, ShopIcon, StoreIcon } from 'tdesign-icons-vue-next'
import type { LocationScope, LocationSummary } from './distribution'

defineProps<{ items:LocationSummary[]; selected:LocationScope; compact:boolean }>()
defineEmits<{ select:[name:LocationScope] }>()
const icons={总体汇总:LayersIcon,装点猫仓库:StoreIcon,装点猫门店:ShopIcon,供应商:BuildingIcon}
</script>

<template>
  <nav class="location-totals" :class="{compact}" aria-label="按存放位置查看库存">
    <div class="summary-heading"><span>存放位置</span><span>总库存</span></div>
    <button v-for="item in items" :key="item.name" type="button" class="location-choice"
      :data-summary="item.name==='总体汇总'?true:undefined" :data-group="item.name==='总体汇总'?undefined:item.name"
      :title="item.sites.length+' 处存放地，锁定库存 '+item.locked+'，可售库存 '+item.available"
      :aria-pressed="selected===item.name" aria-controls="location-details" @click="$emit('select',item.name)">
      <component :is="icons[item.name]" aria-hidden="true"/>
      <span class="choice-label">{{item.name}}</span>
      <strong data-sum-total>{{item.total}}</strong>
      <span class="choice-count" data-counts>{{item.sites.length}} 处 · {{item.entries}} 条明细</span>
    </button>
  </nav>
</template>

<style scoped>
.location-totals {
  display:grid;
  align-self:start;
  position:sticky;
  top:calc(var(--detail-top) + var(--stock-header) + var(--detail-gap));
  padding:var(--td-comp-paddingTB-xxl) var(--td-comp-paddingLR-m);
  background:var(--td-bg-color-container);
  border-radius:var(--td-radius-medium);
  container-type:inline-size;
}
.location-totals.compact { padding-bottom:var(--td-comp-paddingTB-l); }
.location-choice + .location-choice { margin-top:var(--td-comp-margin-s); }
.summary-heading, .location-choice {
  display:flex; align-items:center; padding-inline:var(--td-comp-paddingLR-l);
}
.summary-heading {
  justify-content:space-between; color:var(--td-text-color-secondary);
  min-height:var(--td-comp-size-xxl); font:var(--td-font-body-medium);
}
.compact .summary-heading { min-height:var(--td-comp-size-xl); }
.location-choice {
  display:grid; grid-template-columns:auto minmax(0,1fr) auto;
  gap:var(--td-comp-margin-xs) var(--td-comp-margin-m);
  padding-block:var(--td-comp-paddingTB-m); text-align:left;
  color:var(--td-text-color-primary); font:var(--td-font-body-medium);
  border:0; border-radius:var(--td-radius-default);
  background:transparent; cursor:pointer;
}
.choice-count {
  grid-column:2/-1; font:var(--td-font-body-small);
  color:var(--td-text-color-secondary); font-variant-numeric:tabular-nums;
}
.location-choice svg { font-size:var(--td-comp-size-xxxs); color:var(--td-text-color-secondary); }
.location-choice strong { font:var(--td-font-title-medium); margin-inline-start:auto; font-variant-numeric:tabular-nums; }
.location-choice:hover { background:var(--td-bg-color-container-hover); }
.location-choice:focus-visible { outline:2px solid var(--td-brand-color); }
.location-choice[aria-pressed="true"] { color:var(--td-brand-color); background:var(--td-brand-color-light); }
.location-choice[aria-pressed="true"] .choice-label { font:var(--td-font-mark-medium); }
.location-choice[aria-pressed="true"] :is(svg,.choice-count) { color:inherit; }
@container (max-width:190px) {
  .summary-heading, .location-choice { padding-inline:var(--td-comp-paddingLR-s); column-gap:var(--td-comp-margin-s); }
}
@media(max-height:650px) {
  .location-totals { position:static; }
}
</style>
