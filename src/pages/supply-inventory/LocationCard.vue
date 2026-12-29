<script setup lang="ts">
import { computed } from 'vue'
import { Card as TCard } from 'tdesign-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { purchaseLabel, type SiteBalance } from './distribution'
import type { Position } from './detail'
import type { Operation } from './stock'
import LocationAddress from './LocationAddress.vue'
import SiteComposition from './SiteComposition.vue'

import { inject } from 'vue'
import { inventoryKey } from './stock'
const {can}=inject(inventoryKey)!
const props=defineProps<{site:SiteBalance}>()
defineEmits<{transfer:[position:Position]; operate:[action:Operation,position:Position]}>()
const multiple=computed(()=>props.site.rows.length>1)
const measures=[
  {key:'total',field:'total',label:'总库存'},
  {key:'locked',field:'locked',label:'锁定库存'},
  {key:'available',field:'sale',label:'可售库存'},
] as const
function actionLabel(action:string,position:Position) {
  return [action,position.warehouse,purchaseLabel(position.stockType),position.provider].filter(Boolean).join(' · ')
}
</script>

<template>
  <TCard class="site-card" :bordered="false" role="article" :aria-label="'存储地点 '+site.warehouse" :data-card="site.warehouse">
    <LocationAddress :position="site.first"/>
    <div class="site-balances">
      <table :aria-label="site.warehouse+'库存明细'" :class="{'site-multiple':multiple}">
        <colgroup><col/><col v-for="m in measures" :key="m.key" class="measure"/><col class="action"/></colgroup>
        <thead v-if="multiple">
          <tr>
            <th scope="col" aria-label="购买状态和供货方"></th>
            <th v-for="m in measures" :key="m.key" scope="col" class="detail-secondary">{{m.label}}</th>
            <th scope="col" aria-label="操作"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="position in site.rows" :key="position.key" class="site-line">
            <td><SiteComposition :position="position" :data-part-of="site.warehouse"/></td>
            <td v-for="m in measures" :key="m.key" class="amount">
              <span v-if="!multiple" class="detail-secondary">{{m.label}}</span>
              <span v-bind="{[(multiple?'data-part-':'data-site-')+m.field]:''}"
                :class="{'detail-zero':m.key==='available' && position.available<=0}">{{position[m.key]}}</span>
            </td>
            <td>
              <t-space align="center" size="var(--site-action-gap)">
                <t-link :theme="buttonTheme('edit')" hover="color" href="#"
                  v-if="can('inbound')" :data-inbound="site.warehouse" :data-source="position.key"
                  :aria-label="actionLabel('入库',position)" aria-haspopup="dialog"
                  @click.prevent="$emit('operate','入库',position)">入库</t-link>
                <t-link :theme="buttonTheme('edit')" hover="color" href="#"
                  v-if="can('outbound')" :data-issue="site.warehouse" :data-source="position.key"
                  :disabled="position.available<=0" :aria-disabled="position.available<=0" aria-haspopup="dialog"
                  :aria-label="actionLabel('出库',position)" :title="position.available<=0?'该明细没有可出库库存':undefined"
                  @click.prevent="$emit('operate','出库',position)">出库</t-link>
                <t-link :theme="buttonTheme('preview')" hover="color" href="#"
                  v-if="can('transfer')" :data-transfer="site.warehouse" :data-source="position.key"
                  :disabled="position.available<=0" :aria-disabled="position.available<=0" aria-haspopup="dialog"
                  :aria-label="actionLabel('调拨',position)" :title="position.available<=0?'该明细没有可调拨库存':undefined"
                  @click.prevent="$emit('transfer',position)">调拨</t-link>
                <t-link :theme="buttonTheme('edit')" hover="color" href="#"
                  v-if="can('count')" :data-stocktake="site.warehouse" :data-source="position.key"
                  :aria-label="actionLabel('盘点',position)" aria-haspopup="dialog"
                  @click.prevent="$emit('operate','盘点',position)">盘点</t-link>
                <t-link v-if="can('purchase-change')" :theme="buttonTheme('edit')" hover="color" href="#"
                  :data-convert="site.warehouse" :data-source="position.key"
                  :disabled="position.total<=0" :aria-disabled="position.total<=0" aria-haspopup="dialog"
                  :aria-label="actionLabel('购买变更',position)" :title="position.total<=0?'该明细没有可变更库存':undefined"
                  @click.prevent="$emit('operate','购买变更',position)">购买变更</t-link>
              </t-space>
            </td>
          </tr>
        </tbody>
        <tfoot v-if="multiple">
          <tr class="site-subtotal" :data-subtotal-of="site.warehouse" :aria-label="site.warehouse+'库存汇总'">
            <td></td>
            <td v-for="m in measures" :key="m.key" class="amount">
              <span v-bind="{['data-site-'+m.field]:''}" :class="{'detail-zero':m.key==='available' && site.available<=0}">{{site[m.key]}}</span>
            </td>
            <td></td>
          </tr>
        </tfoot>
      </table>
    </div>
  </TCard>
</template>

<style scoped>
.site-card { min-width:0; --site-action-gap:var(--td-comp-margin-l); }
@media (hover:hover) and (pointer:fine) {
  .site-card:hover { box-shadow:0 3px 10px rgb(0 0 0 / 7%); }
}
@media (hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference) {
  .site-card { transition-property:box-shadow, transform; }
  .site-card:hover { transform:translate(-1px,-1px); }
  /* Cover the original right and bottom edges without obscuring card actions. */
  .site-card:hover::before, .site-card:hover::after { content:''; position:absolute; }
  .site-card:hover::before { inset-block:0; left:100%; width:1px; }
  .site-card:hover::after { inset-inline:0 -1px; top:100%; height:1px; }
}
@media (prefers-reduced-motion:reduce) {
  .site-card { transition:none; }
}
.site-balances {
  margin-block-start:var(--td-comp-margin-m);
  padding-block-start:var(--td-comp-paddingTB-m);
  border-block-start:1px solid var(--td-component-stroke);
}
table {
  width:100%;
  table-layout:fixed;
  border-spacing:0;
  font-variant-numeric:tabular-nums;
}
.measure { width:clamp(100px,16cqi,180px); }
.action { width:clamp(260px,25cqi,292px); }
td, th { padding:0; vertical-align:middle; text-align:right; }
td:first-child { text-align:left; padding-inline-end:var(--td-comp-paddingLR-s); }
td:last-child { text-align:center; white-space:nowrap; }
.amount .detail-secondary { margin-inline-end:var(--td-comp-margin-s); }
.site-subtotal .amount, table:not(.site-multiple) .amount {
  font:var(--td-font-title-medium);
  font-variant-numeric:tabular-nums;
}
.site-multiple tbody td { padding-block:var(--td-comp-paddingTB-s); }
.site-subtotal .amount {
  border-top:1px dashed var(--td-component-border);
  padding-block-start:var(--td-comp-paddingTB-s);
}
@container (max-width:760px) {
  .site-card :deep(.t-card__body) { padding:var(--td-comp-paddingTB-m) var(--td-comp-paddingLR-l); }
  .site-balances { margin-block-start:var(--td-comp-margin-s); padding-block-start:var(--td-comp-paddingTB-s); }
  .measure { width:clamp(54px,13cqi,96px); }
  .amount .detail-secondary { display:block; margin-inline-end:0; margin-block-end:var(--td-comp-margin-xs); }
}
@container (max-width:640px) {
  .site-card { --site-action-gap:var(--td-comp-margin-s); }
  .measure { width:clamp(54px,11cqi,72px); }
  .action { width:clamp(216px,40cqi,248px); }
}
@container (max-width:483px) {
  table, thead, tbody, tfoot { display:block; }
  colgroup, thead th:last-child, tfoot td:last-child { display:none; }
  tr { display:grid; grid-template-columns:minmax(0,1fr) repeat(3,19%); align-items:center; }
  .site-line td:last-child { grid-column:1/-1; padding-block-start:var(--td-comp-paddingTB-s); }
  .site-line td:last-child :deep(.t-space) { display:flex; justify-content:flex-end; }
  .site-multiple tbody td { padding-bottom:0; }
  .site-multiple tbody tr { padding-bottom:var(--td-comp-paddingTB-s); }
}
</style>
