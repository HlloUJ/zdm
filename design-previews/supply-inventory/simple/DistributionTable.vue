<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { Text as TText, type PageInfo, type PrimaryTableCol, type TableProps } from 'tdesign-vue-next'
import { AdminListPage } from '@/components/foundation'
import { lookup } from '../receipt/locations'
import DistributionSummary from './DistributionSummary.vue'
import LocationAddress from './LocationAddress.vue'
import SiteComposition from './SiteComposition.vue'
import TransferPreview from './TransferPreview.vue'
import { useWorkspace } from './detailState'
import { distribution, displayRows, type LocationScope, type SiteBalance } from './distribution'

defineProps<{compact:boolean; narrow:boolean}>()
const { info, selectedLocation, panel, panelWidth } = useWorkspace()
const groups=computed(()=>distribution(info.value.positions))
const selected=computed(()=>groups.value.find(group=>group.name===selectedLocation.value)!)
const page=computed(()=>{
  const {current,pageSize}=panel.value
  return selected.value.sites.slice((current-1)*pageSize,current*pageSize)
})
const container=ref<HTMLElement>()
const transfer=shallowRef<SiteBalance>()
function revealDetails(){
  nextTick(()=>{
    const el=container.value
    if (el && el.getBoundingClientRect().top<parseFloat(getComputedStyle(el).scrollMarginTop))
      el.scrollIntoView({block:'start'})
  })
}
function choose(name:LocationScope){
  selectedLocation.value=name
  revealDetails()
}
function turnPage({current,pageSize}:PageInfo){
  const view=panel.value
  view.current=view.pageSize===pageSize ? current : 1
  view.pageSize=pageSize
  revealDetails()
}
const side=computed(()=>Math.max(178,Math.min(252,Math.round(panelWidth.value*0.23))))
const room=computed(()=>panelWidth.value-side.value-16-64)
const compact=computed(()=>room.value<715)
const columns=computed<PrimaryTableCol[]>(()=>{
  const small=compact.value
  const tiny=room.value<539
  return [
    {colKey:'warehouse',title:'存储地点',width:tiny?222:small?264:372},
    {colKey:'total',title:'总库存',width:small?60:80},
    {colKey:'locked',title:tiny?'锁定':'锁定库存',width:tiny?48:small?74:94},
    {colKey:'available',title:tiny?'可售':'可售库存',width:tiny?48:small?74:94},
    {colKey:'operation',title:'操作',width:tiny?52:small?64:72},
  ]
})
// A site's name, address, purchase lines and totals share the same hover target.
const hoveredSite=ref('')
watch(page,()=>{ hoveredSite.value='' })
const table=computed<TableProps>(()=>({
  data:displayRows(page.value),columns:columns.value,rowKey:'key',hover:false,
  onRowMouseenter:({row})=>{ hoveredSite.value=row.site.warehouse },
  onRowMouseleave:()=>{ hoveredSite.value='' },
  rowAttributes:({row})=>row.kind==='subtotal'
    ? {'data-subtotal-of':row.site.warehouse,'aria-label':row.site.warehouse+'库存汇总'} : {},
  rowspanAndColspan:({row,col})=>{
    if (row.quantity || col.colKey!=='warehouse') return {}
    // The address spans the table. A multi-balance heading leaves room for its one action.
    return {colspan:columns.value.length-(row.kind==='main'?1:0)}
  },
  rowClassName:({row})=>'site-'+row.kind+(row.site.warehouse===hoveredSite.value?' site-hover':''),
  size:compact.value?'small' as const:'medium' as const,
}))
</script>

<template>
  <div class="detail-list distribution" ref="container" :style="{'--summary-width':side+'px'}">
    <DistributionSummary :items="groups" :selected="selectedLocation" @select="choose"/>
    <div id="location-details" role="region" :aria-label="selectedLocation+'明细'">
      <AdminListPage :key="selectedLocation" :table-props="table">
        <template #warehouse="{row}">
          <LocationAddress v-if="row.kind==='info'" :position="row.site.first"/>
          <SiteComposition v-else-if="row.position" :position="row.position" :data-part-of="row.site.warehouse"/>
          <div v-else-if="row.kind==='main'" class="location-identity" :data-site="row.site.warehouse">
            <div class="detail-site-name">{{row.site.warehouse}}</div>
            <div v-if="lookup(row.site.first.organisation)?.tenantType" class="detail-secondary">
              租户 · {{lookup(row.site.first.organisation)?.tenantType}}
            </div>
            <SiteComposition v-if="row.site.rows.length===1" :position="row.site.first" class="detail-secondary"/>
          </div>
        </template>
        <template #total="{row}">
          <span v-if="row.position" data-part-total>{{row.quantity.total}}</span>
          <span v-else data-site-total>{{row.quantity.total}}</span>
        </template>
        <template #locked="{row}">
          <span v-if="row.position" data-part-locked>{{row.quantity.locked}}</span>
          <span v-else data-site-locked>{{row.quantity.locked}}</span>
        </template>
        <template #available="{row}">
          <span v-if="row.position" data-part-sale :class="{'detail-zero':!row.quantity.available}">{{row.quantity.available}}</span>
          <TText v-else data-site-sale :theme="row.quantity.available===0?'warning':undefined">{{row.quantity.available}}</TText>
        </template>
        <template #operation="{row}">
          <t-link v-if="row.kind==='main'" theme="primary" href="#" :data-transfer="row.site.warehouse"
            :disabled="!row.site.available" :aria-disabled="!row.site.available" aria-haspopup="dialog"
            :aria-label="'调拨 · '+row.site.warehouse" :title="!row.site.available?'该地点没有可调拨库存':undefined"
            @click.prevent="transfer=row.site">调拨</t-link>
        </template>
        <template v-if="selected.sites.length>5" #bottomContent>
          <div class="detail-pagination" :data-group-page="selectedLocation">
            <t-pagination size="small" :total="selected.sites.length" :current="panel.current"
              :page-size="panel.pageSize" :page-size-options="[5,10,20]" @change="turnPage"/>
          </div>
        </template>
        <template #empty>
          <t-empty :description="selectedLocation==='总体汇总'?'该规格暂无库存':selectedLocation+'暂无库存'"/>
        </template>
      </AdminListPage>
    </div>
    <TransferPreview v-if="transfer" :product="info.product" :site="transfer" @close="transfer=undefined"/>
  </div>
</template>

<style scoped>
.distribution {
  display:grid;
  grid-template-columns:var(--summary-width) minmax(0,1fr);
  gap:var(--detail-gap);
  font-variant-numeric:tabular-nums;
}
#location-details { min-width:0; container-type:inline-size; }
#location-details :deep(.zdm-official-list-page) { min-height:100%; box-sizing:border-box; }
@container (max-width:570px) {
  #location-details :deep(.zdm-official-list-page) { padding-inline:var(--td-comp-paddingLR-l); }
}
.distribution :deep(tr.site-hover) { background-color:var(--td-bg-color-container-hover); }
.distribution :deep(.site-main > td) { padding-block-end:0; border-bottom-color:transparent; }
.distribution :deep(.site-info > td) { padding-block-start:var(--td-comp-paddingTB-xs); }
.distribution :deep(.site-info:has(+ .site-line) > td) {
  padding-block-end:var(--td-comp-paddingTB-s);
  border-bottom-color:transparent;
}
.distribution :deep(.site-subtotal > td) { padding-block:var(--td-comp-paddingTB-m); }
.distribution :deep(.site-line > td) {
  padding-block:var(--td-comp-paddingTB-s);
  color:var(--td-text-color-secondary);
  font-variant-numeric:tabular-nums;
}
.distribution :deep(.site-line:has(+ .site-line) > td),
.distribution :deep(.site-line:has(+ .site-subtotal) > td:is(:first-child,:last-child)) { border-bottom-color:transparent; }
[data-part-of] { color:var(--td-text-color-primary); }
.location-identity { display:flex; align-items:center; flex-wrap:wrap; gap:var(--td-comp-margin-xs) var(--td-comp-margin-m); }
.detail-site-name { overflow-wrap:anywhere; }
</style>
