<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { Text as TText, type PageInfo, type PrimaryTableCol, type TableProps } from 'tdesign-vue-next'
import { AdminListPage, type ListFilter } from '@/components/foundation'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { lookup } from '../receipt/locations'
import DistributionSummary from './DistributionSummary.vue'
import LocationAddress from './LocationAddress.vue'
import { selectField, useWorkspace } from './detailState'
import { distribution, summary, type LocationScope } from './distribution'
import { own, external } from './stock'

defineProps<{compact:boolean; narrow:boolean}>()
const { info, matches, selectedLocation, scope, panel, panelWidth, apply, reset, lookUp } = useWorkspace()
const groups=computed(()=>distribution(info.value.positions))
const selected=computed(()=>groups.value.find(group=>group.name===selectedLocation.value)!)
const filters=computed<ListFilter[]>(()=>[
  {...selectField('warehouse','详细位置',[...new Set(selected.value.rows.map(r=>r.warehouse))]),filterable:true},
  {key:'stockType',label:'购买状态',kind:'select',options:[
    {value:own,label:'已购买'},{value:external,label:'未购买'},
  ]},
  ...(panel.value.draft.stockType===external
    ? [{...selectField('provider','供货方',info.value.product.providers),filterable:true}] : []),
])
const filtered=computed(()=>Object.values(scope.value).some(Boolean))
const results=computed(()=>filtered.value ? summary(selected.value.rows.filter(matches)) : selected.value)
const page=computed(()=>{
  const {current,pageSize}=panel.value
  return results.value.rows.slice((current-1)*pageSize,current*pageSize)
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

// The right pane has less space than the other detail tables at the same viewport.
const side=computed(()=>Math.max(184,Math.min(292,Math.round(panelWidth.value*0.23))))
const room=computed(()=>panelWidth.value-side.value-16-64)
const compact=computed(()=>room.value<950)
const mergePurchase=computed(()=>room.value<760)
const stackLinks=computed(()=>room.value<665)
const stackStock=computed(()=>room.value<600)
const columns=computed<PrimaryTableCol[]>(()=>{
  const small=compact.value
  return [
    {colKey:'warehouse',title:'详细位置',width:stackStock.value?132:small?178:226},
    {colKey:'purchase',title:mergePurchase.value?'购买 / 供货方':'装点猫购买',width:mergePurchase.value?104:small?96:118},
    ...(mergePurchase.value?[]:[{colKey:'provider',title:'供货方',width:small?108:134}]),
    ...(stackStock.value ? [{colKey:'stock',title:'库存',width:94}] : [
      {colKey:'total',title:'总库存',width:small?66:90},
      {colKey:'locked',title:'锁定库存',width:small?78:101},
      {colKey:'available',title:'可售库存',width:small?78:101},
    ]),
    {colKey:'action',title:'操作',width:stackLinks.value?80:small?148:166},
  ]
})
const table=computed<TableProps>(()=>({
  data:page.value,columns:columns.value,rowKey:'key',hover:true,
  size:compact.value?'small' as const:'medium' as const,
  rowspanAndColspan:({row,rowIndex,col})=>{
    // Positions at the same site are contiguous. Never merge over a page boundary.
    if (col.colKey!=='warehouse' || page.value[rowIndex-1]?.warehouse===row.warehouse) return {}
    return {rowspan:page.value.filter(item=>item.warehouse===row.warehouse).length}
  },
}))
</script>

<template>
  <div class="detail-list distribution" ref="container" :style="{'--summary-width':side+'px'}">
    <DistributionSummary :items="groups" :selected="selectedLocation" @select="choose"/>
    <div id="location-details" role="region" :aria-label="selectedLocation+'明细'">
      <AdminListPage :key="selectedLocation" v-model:filter-values="panel.draft" :filters="filters" :table-props="table"
        @search="apply()" @reset="reset">
        <template v-if="filtered" #topContent>
          <div class="match-summary" data-filtered>
            <strong>筛选合计</strong>
            <span>{{results.sites}} 处存放地 · {{results.rows.length}} 条明细</span>
            <span>总库存 {{results.total}}</span>
            <span>锁定库存 {{results.locked}}</span>
            <span>可售库存 <span :class="{'detail-zero':!results.available}">{{results.available}}</span></span>
          </div>
        </template>
        <template #warehouse="{row}">
          <div class="location-name">{{row.warehouse}}</div>
          <div class="detail-site-name detail-secondary">
            <span>{{lookup(row.organisation)?.tenantType ? '租户 · '+lookup(row.organisation)?.tenantType : row.place}}</span>
            <LocationAddress :position="row"/>
          </div>
          <div v-if="row.site==='其他'" class="detail-secondary manual-address" :title="row.address">{{row.address}}</div>
        </template>
        <template #purchase="{row}">
          <span :data-position="row.key">{{row.stockType===own?'已购买':'未购买'}}</span>
          <template v-if="mergePurchase && row.provider">
            <div class="detail-secondary">{{row.provider}}</div>
            <div class="detail-secondary" v-if="lookup(row.providerKey)?.tenantType">{{lookup(row.providerKey)?.tenantType}}</div>
          </template>
        </template>
        <template #provider="{row}">
          <span v-if="row.provider">{{row.provider}}</span>
          <span v-else class="detail-secondary">—</span>
          <div class="detail-secondary" v-if="lookup(row.providerKey)?.tenantType">{{lookup(row.providerKey)?.tenantType}}</div>
        </template>
        <template #total="{row}"><span data-position-total>{{row.total}}</span></template>
        <template #locked="{row}"><span data-position-locked>{{row.locked}}</span></template>
        <template #available="{row}">
          <TText data-position-sale :theme="row.available===0?'warning':undefined">{{row.available}}</TText>
        </template>
        <template #stock="{row}">
          <div class="stock-line">总库存 <span data-position-total>{{row.total}}</span></div>
          <div class="stock-line">锁定 <span data-position-locked>{{row.locked}}</span></div>
          <div class="stock-line">可售 <span data-position-sale :class="{'detail-zero':!row.available}">{{row.available}}</span></div>
        </template>
        <template #action="{row}">
          <t-space :direction="stackLinks?'vertical':'horizontal'" :size="stackLinks?'small':'medium'">
            <t-link :theme="buttonTheme('view')" :data-filter="row.key" :disabled="!row.locked" href="#"
              @click.prevent="lookUp(row,'orders')">查看订单</t-link>
            <t-link :theme="buttonTheme('view')" :data-ledger="row.key" href="#"
              @click.prevent="lookUp(row,'history')">变动记录</t-link>
          </t-space>
        </template>
        <template v-if="results.rows.length>5" #bottomContent>
          <div class="detail-pagination" :data-group-page="selectedLocation">
            <t-pagination size="small" :total="results.rows.length" :current="panel.current"
              :page-size="panel.pageSize" :page-size-options="[5,10,20]" @change="turnPage"/>
          </div>
        </template>
        <template #empty>
          <t-empty :description="filtered?'没有符合条件的记录':selectedLocation==='总体汇总'?'该规格暂无库存':selectedLocation+'暂无库存'">
            <template v-if="filtered" #action><t-link theme="primary" href="#" @click.prevent="reset">清空查询条件</t-link></template>
          </t-empty>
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
.location-name { overflow-wrap:anywhere; }
.detail-site-name { gap:var(--td-comp-margin-xs); }
.manual-address { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.match-summary { display:flex; flex-wrap:wrap; gap:var(--td-comp-margin-xs) var(--td-comp-margin-l); padding-bottom:var(--td-comp-paddingTB-l); }
.match-summary strong { font:var(--td-font-mark-medium); color:var(--td-text-color-primary); }
.stock-line { display:flex; justify-content:space-between; font:var(--td-font-body-small); }
@container (max-width:840px) {
  .distribution :deep(.t-form.zdm-admin-filter-form.zdm-standard-query .filter-row) {
    grid-template-columns:minmax(0,1fr) auto;
  }
}
@container (max-width:650px) {
  #location-details :deep(.zdm-official-list-page) { padding:var(--td-comp-paddingTB-l) var(--td-comp-paddingLR-l); }
  .distribution :deep(.t-form.zdm-admin-filter-form.zdm-standard-query .filter-row) {
    grid-template-columns:minmax(0,1fr);
    row-gap:var(--td-comp-margin-m);
  }
  .distribution :deep(.t-form.zdm-admin-filter-form.zdm-standard-query .filter-fields) { row-gap:var(--td-comp-margin-m); }
}
</style>
