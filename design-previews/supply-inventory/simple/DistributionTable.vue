<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { Text as TText, type PageInfo, type PrimaryTableCol, type TableProps } from 'tdesign-vue-next'
import { ChevronDownIcon, ChevronRightIcon } from 'tdesign-icons-vue-next'
import { AdminListPage, type ListFilter } from '@/components/foundation'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { lookup, places, type Place } from '../receipt/locations'
import LocationAddress from './LocationAddress.vue'
import { selectField, useWorkspace } from './detailState'
import { distribution } from './distribution'
import { own, external } from './stock'

const props=defineProps<{compact:boolean; narrow:boolean}>()
const { info, matches, groups, scope, panel, apply, reset, lookUp } = useWorkspace()
const locations=computed(()=>{
  const product=info.value.product
  const place=panel.value.draft.place
  return product.warehouses.filter(name=>!place || product.sites[name].place===place)
})
watch(locations,names=>{
  const {warehouse}=panel.value.draft
  if (warehouse && !names.includes(String(warehouse))) delete panel.value.draft.warehouse
})
const filters=computed<ListFilter[]>(()=>[
  selectField('place','存放位置',[...places]),
  {...selectField('warehouse','详细位置',locations.value),filterable:true},
  {key:'stockType',label:'购买状态',kind:'select',options:[
    {value:own,label:'已购买'},{value:external,label:'未购买'},
  ]},
  ...(panel.value.draft.stockType===external
    ? [{...selectField('provider','供货方',info.value.product.providers),filterable:true}] : []),
])
const filtered=computed(()=>Object.values(scope.value).some(Boolean))
const rows=computed(()=>info.value.positions.filter(row=>
  (!scope.value.place || row.place===scope.value.place) && matches(row)))
const visiblePlaces=computed(()=>places.filter(place=>rows.value.some(row=>row.place===place)))
const anyExpanded=computed(()=>visiblePlaces.value.some(place=>groups[place].expanded))
function toggleAll(){
  const expand=!anyExpanded.value
  for (const place of visiblePlaces.value) groups[place].expanded=expand
}
const container=ref<HTMLElement>()
function turnPage(place:Place,{current,pageSize}:PageInfo){
  const group=groups[place]
  group.current=group.pageSize===pageSize?current:1
  group.pageSize=pageSize
  nextTick(()=>container.value?.querySelector('[data-group="'+place+'"]')?.scrollIntoView({block:'nearest'}))
}
const columns=computed<PrimaryTableCol[]>(()=>[
  {colKey:'warehouse',title:'存放位置',width:props.narrow?160:props.compact?206:258},
  {colKey:'purchase',title:props.narrow?'购买 / 供货方':'装点猫购买',width:props.compact?112:138},
  ...(props.narrow?[]:[{colKey:'provider',title:'供货方',width:props.compact?132:172}]),
  {colKey:'total',title:'总库存',width:props.compact?66:106},
  {colKey:'locked',title:'锁定库存',width:props.compact?78:116},
  {colKey:'available',title:'可售库存',width:props.compact?78:116},
  {colKey:'action',title:'操作',width:props.narrow?94:props.compact?158:178},
])
const table=computed<TableProps>(()=>({
  data:distribution(rows.value,groups),columns:columns.value,rowKey:'key',hover:true,
  size:props.compact?'small' as const:'medium' as const,
  rowClassName:({row})=>'distribution-'+row.kind,
  rowspanAndColspan:({row,col})=>{
    if (col.colKey!=='warehouse') return {}
    if (row.kind==='pager') return {colspan:columns.value.length}
    if (row.kind==='position') return {rowspan:row.span}
    return {colspan:columns.value.length-4}
  },
}))
</script>

<template>
  <div class="detail-list distribution" ref="container">
    <AdminListPage v-model:filter-values="panel.draft" :filters="filters" :table-props="table"
      @search="apply()" @reset="reset">
      <template #warehouse="{row}">
        <div v-if="row.kind==='summary'" class="group-title" data-summary>
          <strong>{{filtered?'筛选合计':'合计'}}</strong>
          <span class="detail-secondary">{{row.sites}} 处存放地 · {{row.items}} 条明细</span>
        </div>
        <div v-else-if="row.kind==='group'" class="group-title" :data-group="row.place">
          <t-button variant="text" size="small" theme="default"
            :aria-label="(groups[row.place].expanded?'收起':'展开')+row.place+'明细'"
            :aria-expanded="groups[row.place].expanded" @click="groups[row.place].expanded=!groups[row.place].expanded">
            <template #icon><ChevronDownIcon v-if="groups[row.place].expanded"/><ChevronRightIcon v-else/></template>
            <strong>{{row.place}}</strong>
          </t-button>
          <span class="detail-secondary">{{row.sites}} 处 · {{row.items}} 条明细</span>
        </div>
        <div v-else-if="row.kind==='pager'" :data-group-page="row.place">
          <t-pagination size="small" :total="row.items" :current="groups[row.place].current"
            :page-size="groups[row.place].pageSize" :page-size-options="[5,10,20]" @change="turnPage(row.place,$event)"/>
        </div>
        <div v-else class="distribution-location">
          <div class="detail-site-name"><span>{{row.warehouse}}</span><LocationAddress :position="row"/></div>
          <div class="detail-secondary" v-if="lookup(row.organisation)?.tenantType">
            租户 · {{lookup(row.organisation)?.tenantType}}
          </div>
          <div v-if="row.site==='其他'" class="detail-secondary manual-address" :title="row.address">{{row.address}}</div>
        </div>
      </template>
      <template #purchase="{row}">
        <span :data-position="row.key">{{row.stockType===own?'已购买':'未购买'}}</span>
        <div class="detail-secondary" v-if="narrow && row.provider">{{row.provider}}</div>
      </template>
      <template #provider="{row}">
        <span v-if="row.provider">{{row.provider}}</span>
        <span v-else class="detail-secondary">—</span>
        <div class="detail-secondary" v-if="lookup(row.providerKey)?.tenantType">{{lookup(row.providerKey)?.tenantType}}</div>
      </template>
      <template #total="{row}">
        <span v-if="row.kind==='position'" data-position-total>{{row.total}}</span>
        <strong v-else data-sum-total>{{row.total}}</strong>
      </template>
      <template #locked="{row}">
        <span v-if="row.kind==='position'" data-position-locked>{{row.locked}}</span>
        <strong v-else data-sum-locked>{{row.locked}}</strong>
      </template>
      <template #available="{row}">
        <TText v-if="row.kind==='position'" data-position-sale :theme="row.available===0?'warning':undefined">{{row.available}}</TText>
        <strong v-else data-sum-sale :class="{'detail-zero':!row.available}">{{row.available}}</strong>
      </template>
      <template #action="{row}">
        <t-link v-if="row.kind==='summary'" :theme="buttonTheme('view')" href="#" data-toggle-all @click.prevent="toggleAll">
          {{anyExpanded?'全部收起':'全部展开'}}
        </t-link>
        <t-space v-else-if="row.kind==='position'" :direction="narrow?'vertical':'horizontal'" :size="narrow?'small':'medium'">
          <t-link :theme="buttonTheme('view')" :data-filter="row.key" :disabled="!row.locked" href="#"
            @click.prevent="lookUp(row,'orders')">查看订单</t-link>
          <t-link :theme="buttonTheme('view')" :data-ledger="row.key" href="#"
            @click.prevent="lookUp(row,'history')">变动记录</t-link>
        </t-space>
      </template>
      <template #empty>
        <t-empty :description="filtered?'没有符合条件的记录':'该规格暂无库存'">
          <template v-if="filtered" #action><t-link theme="primary" href="#" @click.prevent="reset">清空查询条件</t-link></template>
        </t-empty>
      </template>
    </AdminListPage>
  </div>
</template>

<style scoped>
.distribution { font-variant-numeric:tabular-nums; }
.group-title { display:flex; align-items:center; gap:var(--td-comp-margin-m); flex-wrap:wrap; }
.group-title[data-group] { scroll-margin-top:calc(var(--detail-top) + var(--stock-header) + var(--detail-gap)); }
.distribution strong { font:var(--td-font-mark-medium); }
.distribution :deep(.distribution-group > td) {
  background-color:var(--td-bg-color-secondarycontainer);
  padding-block:var(--td-comp-paddingTB-s);
}
.distribution :deep(.distribution-summary > td) { padding-block:var(--td-comp-paddingTB-m); }
.distribution :deep(.distribution-pager > td) { padding-block:var(--td-comp-paddingTB-s); }
.distribution-location { padding-inline-start:calc(var(--td-comp-margin-xxl) + var(--td-comp-margin-xl)); }
.manual-address { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
@media(max-width:1420px) {
  .distribution-location { padding-inline-start:var(--td-comp-margin-xxl); }
}
@media(max-width:1100px) {
  .distribution-location { padding-inline-start:var(--td-comp-margin-s); }
}
</style>
