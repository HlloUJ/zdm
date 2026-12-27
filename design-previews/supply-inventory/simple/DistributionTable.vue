<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Text as TText, type PageInfo, type PrimaryTableCol, type TableProps } from 'tdesign-vue-next'
import { AdminListPage } from '@/components/foundation'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { lookup } from '../receipt/locations'
import DistributionSummary from './DistributionSummary.vue'
import LocationAddress from './LocationAddress.vue'
import SiteComposition from './SiteComposition.vue'
import { useWorkspace } from './detailState'
import { distribution, type LocationScope, type SiteBalance } from './distribution'

defineProps<{compact:boolean; narrow:boolean}>()
const { info, selectedLocation, panel, panelWidth, lookUp } = useWorkspace()
const groups=computed(()=>distribution(info.value.positions))
const selected=computed(()=>groups.value.find(group=>group.name===selectedLocation.value)!)
const page=computed(()=>{
  const {current,pageSize}=panel.value
  return selected.value.sites.slice((current-1)*pageSize,current*pageSize)
})
const container=ref<HTMLElement>()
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
function inspect(site:SiteBalance,to:'orders'|'history'){
  // The main links cover the whole site. Split entries keep their own links in the popup.
  lookUp(site.rows.length===1 ? site.first : {warehouse:site.warehouse},to)
}
const side=computed(()=>Math.max(178,Math.min(252,Math.round(panelWidth.value*0.23))))
const room=computed(()=>panelWidth.value-side.value-16-64)
const compact=computed(()=>room.value<715)
const stackLinks=computed(()=>room.value<580)
const columns=computed<PrimaryTableCol[]>(()=>{
  const small=compact.value
  const tiny=room.value<495
  return [
    {colKey:'warehouse',title:'详细位置',width:tiny?178:small?188:245},
    {colKey:'total',title:'总库存',width:small?66:90},
    {colKey:'locked',title:tiny?'锁定':'锁定库存',width:tiny?50:small?80:105},
    {colKey:'available',title:tiny?'可售':'可售库存',width:tiny?50:small?80:105},
    {colKey:'action',title:'操作',width:stackLinks.value?80:small?150:168},
  ]
})
const table=computed<TableProps>(()=>({
  data:page.value,columns:columns.value,rowKey:'warehouse',hover:true,
  size:compact.value?'small' as const:'medium' as const,
}))
</script>

<template>
  <div class="detail-list distribution" ref="container" :style="{'--summary-width':side+'px'}">
    <DistributionSummary :items="groups" :selected="selectedLocation" :compact="compact" @select="choose"/>
    <div id="location-details" role="region" :aria-label="selectedLocation+'明细'">
      <AdminListPage :key="selectedLocation" :table-props="table">
        <template #warehouse="{row}">
          <div class="location-identity" :data-site="row.warehouse">
            <div class="detail-site-name">
              <span>{{row.warehouse}}</span>
              <LocationAddress :position="row.first"/>
            </div>
            <div v-if="lookup(row.first.organisation)?.tenantType" class="detail-secondary">
              租户 · {{lookup(row.first.organisation)?.tenantType}}
            </div>
            <div v-if="row.first.site==='其他'" class="detail-secondary manual-address" :title="row.first.address">
              {{row.first.address}}
            </div>
            <SiteComposition :site="row"/>
          </div>
        </template>
        <template #total="{row}"><span data-site-total>{{row.total}}</span></template>
        <template #locked="{row}"><span data-site-locked>{{row.locked}}</span></template>
        <template #available="{row}">
          <TText data-site-sale :theme="row.available===0?'warning':undefined">{{row.available}}</TText>
        </template>
        <template #action="{row}">
          <t-space :direction="stackLinks?'vertical':'horizontal'" :size="stackLinks?'small':'medium'">
            <t-link :theme="buttonTheme('view')" :data-site-orders="row.warehouse" :disabled="!row.locked" href="#"
              @click.prevent="inspect(row,'orders')">查看订单</t-link>
            <t-link :theme="buttonTheme('view')" :data-site-history="row.warehouse" href="#"
              @click.prevent="inspect(row,'history')">变动记录</t-link>
          </t-space>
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
.location-identity { display:flex; flex-direction:column; align-items:flex-start; gap:var(--td-comp-margin-xs); }
.detail-site-name { gap:var(--td-comp-margin-xs); overflow-wrap:anywhere; }
.manual-address { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
</style>
