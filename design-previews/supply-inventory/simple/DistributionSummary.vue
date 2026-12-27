<script setup lang="ts">
import { BuildingIcon, ChevronRightIcon, LayersIcon, ShopIcon, StoreIcon } from 'tdesign-icons-vue-next'
import type { LocationScope, LocationSummary } from './distribution'

defineProps<{ items:LocationSummary[]; selected:LocationScope }>()
defineEmits<{ select:[name:LocationScope] }>()
const icons={总体汇总:LayersIcon,装点猫仓库:StoreIcon,装点猫门店:ShopIcon,供应商:BuildingIcon}
</script>

<template>
  <nav class="location-totals" aria-label="按存放位置查看库存">
    <button v-for="item in items" :key="item.name" type="button" class="location-choice"
      :data-summary="item.name==='总体汇总'?true:undefined" :data-group="item.name==='总体汇总'?undefined:item.name"
      :aria-pressed="selected===item.name" aria-controls="location-details" @click="$emit('select',item.name)">
      <span class="choice-label">
        <component :is="icons[item.name]"/>
        <strong>{{item.name}}</strong>
        <span class="site-count">{{item.sites}} 处<span> · {{item.rows.length}} 条<span class="suffix">明细</span></span></span>
        <ChevronRightIcon/>
      </span>
      <span class="choice-numbers">
        <span>总库存<strong data-sum-total>{{item.total}}</strong></span>
        <span>锁定<span class="suffix">库存</span><strong data-sum-locked>{{item.locked}}</strong></span>
        <span>可售<span class="suffix">库存</span><strong data-sum-sale :class="{'detail-zero':!item.available}">{{item.available}}</strong></span>
      </span>
    </button>
  </nav>
</template>

<style scoped>
.location-totals {
  display:grid;
  align-self:start;
  position:sticky;
  top:calc(var(--detail-top) + var(--stock-header) + var(--detail-gap));
  padding:var(--td-comp-paddingTB-m);
  background:var(--td-bg-color-container);
  border-radius:var(--td-radius-medium);
  gap:var(--td-comp-margin-xs);
  container-type:inline-size;
}
.location-choice {
  display:grid; gap:var(--td-comp-margin-s);
  color:var(--td-text-color-primary); font:inherit; text-align:left;
  padding:var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-l);
  border:0; border-radius:var(--td-radius-default);
  background:transparent; cursor:pointer;
}
.location-choice:hover { background:var(--td-bg-color-container-hover); }
.location-choice:focus-visible { outline:2px solid var(--td-brand-color); }
.location-choice[aria-pressed="true"] { color:var(--td-brand-color); background:var(--td-brand-color-light); }
.choice-label { display:flex; align-items:center; gap:var(--td-comp-margin-s); }
.choice-label strong { font:var(--td-font-mark-medium); }
.choice-label > svg { font-size:var(--td-comp-size-xxxs); }
.choice-label > svg:last-child { color:var(--td-text-color-placeholder); }
.choice-numbers, .site-count { font:var(--td-font-body-small); color:var(--td-text-color-secondary); }
.site-count { margin-inline-start:auto; white-space:nowrap; }
.choice-numbers { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); }
.choice-numbers strong {
  display:block; font:var(--td-font-title-medium); font-variant-numeric:tabular-nums;
  color:var(--td-text-color-primary); overflow-wrap:anywhere;
}
.choice-numbers .detail-zero { color:var(--td-warning-color); }
[aria-pressed="true"] :is(.site-count, .choice-numbers, .choice-label > svg:last-child, strong:not(.detail-zero)) {
  color:inherit;
}
@container (max-width:246px) {
  .choice-label { gap:var(--td-comp-margin-xs); }
}
@container (max-width:229px) {
  .location-choice { padding-inline:var(--td-comp-paddingLR-s); }
  .site-count .suffix { display:none; }
}
@container (max-width:190px) {
  .choice-label > svg:first-child, .suffix { display:none; }
}
@container (max-width:178px) {
  .site-count > span { display:none; }
  .choice-numbers strong { font:var(--td-font-mark-medium); }
}
@media(max-height:735px) {
  .location-totals { position:static; }
}
</style>
