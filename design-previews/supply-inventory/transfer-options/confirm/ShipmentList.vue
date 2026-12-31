<script setup lang="ts">
import StorageName from '../../list-transfer-multi/StorageName.vue'
import type { Group } from './summary'

defineProps<{groups:Group[]}>()
</script>

<template>
  <div class="shipment-list">
    <div class="shipment-head" aria-hidden="true"><span>调出地点</span><span>调入地点及数量</span></div>
    <section v-for="g in groups" :key="g.name ?? g.storage.site" :data-source="g.name ?? g.storage.site">
      <div class="shipment-origin">
        <StorageName :storage="g.storage"/>
        <span>调出 <b data-out>{{g.total}}</b></span>
      </div>
      <div class="shipment-grid">
        <div v-for="r in g.receivers" :key="r.name ?? r.storage.site" :data-in="r.name ?? r.storage.site">
          <StorageName :storage="r.storage"/><b data-amount>{{r.amount}}</b>
        </div>
      </div>
    </section>
  </div>
</template>

<style>
/* All five alternatives use the same product summary and native confirmation actions. */
.transfer-review {
  --soft:var(--td-bg-color-secondarycontainer);
  --over:var(--td-bg-color-secondarycontainer-hover);
  --surface:var(--td-bg-color-container);
  --emphasis:var(--td-font-mark-medium);
  container-type:inline-size;
}
.transfer-review [data-out] {font:var(--td-font-title-large); color:var(--brand)}
.transfer-review [data-amount] {font:var(--td-font-title-medium)}
.transfer-review [data-source]:hover {background:var(--over)}
.transfer-review .storage-supplier {font:var(--small); color:var(--muted)}
.transfer-review [data-source] {overflow-wrap:anywhere}
.transfer-review .alloc-review-scroll {outline-offset:-2px}

/* 01. Each horizontal band is a source. The right hand side reads across in pairs. */
.shipment-list {--origin:29%; border-block-end:1px solid var(--rule)}
.shipment-list > * {display:grid; grid-template-columns:var(--origin) minmax(0,1fr)}
.shipment-head {position:sticky; top:0; z-index:1; background:var(--soft); color:var(--muted)}
.shipment-head span {padding:10px 16px}
.shipment-head span:last-child {padding-left:24px}
.shipment-list > section + section {border-top:1px solid var(--rule)}
.shipment-origin {display:flex; flex-direction:column; justify-content:center; align-items:start; gap:6px; padding:18px 16px; font:var(--td-font-title-medium)}
.shipment-origin > :last-child {display:flex; align-items:center; gap:8px; color:var(--muted); font:var(--small)}
.shipment-grid {display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); padding:6px 16px 6px 24px; gap:0 38px; border-left:1px solid var(--rule)}
.shipment-grid [data-in] {display:flex; justify-content:space-between; gap:16px; align-items:center; padding:14px 0}
.shipment-grid [data-in]:nth-child(n+3) {border-top:1px dashed var(--rule)}
.shipment-grid [data-amount] {text-align:right}
@container (max-width:660px) {
  .shipment-list {--origin:36%}
  .shipment-grid {grid-template-columns:minmax(0,1fr);padding:4px 12px}
  .shipment-grid [data-in] + [data-in] {border-top:1px dashed var(--rule)}
  .shipment-grid [data-in] {padding:8px 0}
}
</style>
