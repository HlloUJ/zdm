<script setup lang="ts">
import { computed,h,ref } from 'vue'
import { AdminListPage, type FilterValues, type ListFilter } from '@/components/foundation'
import Goods from '../Goods.vue'
import { items, sites, statusOf, commonFilters, matches, metrics, type Product, type Metric } from './model'
const props=defineProps<{matrix:boolean;resultIds?:string[]}>()
const emit=defineEmits(['open','ticket','trial'])
const filters=ref<FilterValues>({}), selected=ref<FilterValues>({})
const page=ref(1), pageSize=ref(10)
const expanded=ref<(string|number)[]>([props.resultIds?.[0]||items[0].id])
const measure=ref<Metric>('free')
const fields:ListFilter[]=[...commonFilters,{key:'status',label:'库存状态',kind:'select',
  options:['有可售库存','全部锁定','无库存'].map(value=>({value,label:value}))}]
const records=computed(()=>[...items].sort((a,b)=>Number(!!props.resultIds?.includes(b.id))-Number(!!props.resultIds?.includes(a.id))).filter(p=>{
  const f=selected.value
  return (!f.q || matches(p,String(f.q)))&&(!f.kind||f.kind===p.kind)
    && (!f.status||(f.status==='有可售库存'?p.free>0:statusOf(p)===f.status))
}))
function search(reset=false){
  if(reset) filters.value={}
  selected.value={...filters.value}
  page.value=1
  expanded.value=reset?[items[0].id]:[]
}
function changePage(info:{current:number,pageSize:number}){
  page.value=info.pageSize===pageSize.value?info.current:1
  pageSize.value=info.pageSize
}
const productColumns=[
  {colKey:'product',title:'商品信息',width:245},
  {colKey:'spec',title:'销售规格',width:170},
]
const qtyColumns=Object.entries(metrics).map(([colKey,title])=>({colKey,title,width:101,align:'right' as const}))
const columnSet=computed(()=>props.matrix ? [
  ...productColumns,
  ...sites.map(site=>({colKey:'place'+site.id,title:site.name,minWidth:123})),
  {colKey:'all',title:'合计',width:80,align:'right' as const},
  {colKey:'operation',title:'操作',width:133},
] : [
  ...productColumns,{colKey:'oversell',title:'允许超卖',width:91,align:'center' as const},
  ...qtyColumns,{colKey:'status',title:'库存状态',width:117,align:'center' as const},
  {colKey:'operation',title:'操作',width:217},
])
const table=computed(()=>({
  data:records.value,columns:columnSet.value,rowKey:'id',hover:true,tableLayout:'fixed' as const,
  pagination:{current:page.value,pageSize:pageSize.value,pageSizeOptions:[10,20,50],total:records.value.length},
  ...props.matrix?{}:{
    expandedRowKeys:expanded.value,
    onExpandChange:(keys:(string|number)[])=>{expanded.value=keys},
    expandedRow:(_h:unknown,{row:p}:{row:Product})=>h('div',{class:'location-strip'},p.bins.map(b=>
      h('section',{class:'location-block'},[
        h('div',{class:'split'},[h('strong',b.name),h('span',{class:b.free?'available':'minor'},'可售 '+b.free+' '+p.unit)]),
        h('div',{class:'secondary'},'库存 '+b.stock+'　锁定 '+b.locked),
      ])
    )),
  },
}))
</script>
<template>
  <AdminListPage v-model:filter-values="filters" :filters="fields" :table-props="table"
    @search="search()" @reset="search(true)" @page-change="changePage">
    <template v-if="matrix" #topContent>
      <div class="split matrix-tools">
        <t-radio-group v-model="measure" variant="outline" aria-label="矩阵数量">
          <t-radio-button v-for="m in (['free','stock','locked'] as const)" :key="m" :value="m">{{metrics[m]}}</t-radio-button>
        </t-radio-group>
        <span class="secondary">横条表示各地点占本规格{{metrics[measure]}}的比例</span>
      </div>
    </template>
    <template #product="{row}"><Goods :p="row"/><span v-if="resultIds?.includes(row.id)" class="minor success">本单已更新</span></template>
    <template #spec="{row}">{{row.spec}}<div class="minor">{{matrix ? (row.oversell?'允许超卖':'不允许超卖') : '单位 · '+row.unit}}</div></template>
    <template #oversell="{row}">{{row.oversell?'是':'否'}}</template>
    <template #stock="{row}"><span class="number">{{row.stock}}</span></template>
    <template #locked="{row}">
      <t-link v-if="row.locked" theme="primary" hover="color" @click="emit('open',row,'lock')">{{row.locked}}</t-link>
      <span v-else class="secondary">0</span>
    </template>
    <template #free="{row}"><strong :class="row.free?'available number':'number'">{{row.free}}</strong></template>
    <template #status="{row}">
      <t-tag v-if="!row.free" variant="light" :theme="row.locked?'warning':'default'">{{statusOf(row)}}</t-tag>
      <span v-else class="state-text"><i></i>有可售库存</span>
    </template>
    <template v-for="s in sites" :key="s.id" #[('place'+s.id)]="{row}">
      <button type="button" class="matrix-cell" :aria-label="row.name+' '+s.name+' '+metrics[measure]+row.bins[s.id][measure]"
        :title="'库存 '+row.bins[s.id].stock+'，锁定 '+row.bins[s.id].locked+'，可售 '+row.bins[s.id].free"
        @click="emit('open',row,'balance',s.id)">
        <b :class="{muted:!row.bins[s.id][measure]}">{{row.bins[s.id][measure]}}</b>
        <span v-if="measure==='free' && row.bins[s.id].stock && !row.bins[s.id].free" class="minor attention">全部锁定</span>
        <span class="bar"><i :style="{width:((row.bins[s.id][measure]/(row[measure]||1))*100)+'%'}"></i></span>
      </button>
    </template>
    <template #all="{row}"><strong :class="{available:row[measure]}">{{row[measure]}}</strong><span class="minor"> {{row.unit}}</span></template>
    <template #operation="{row}">
      <t-space size="medium">
        <t-link theme="primary" @click="emit('open',row,'balance')">详情</t-link>
        <template v-if="!matrix">
          <t-link theme="primary" @click="emit('ticket','入库',row)">入库</t-link>
          <t-link theme="primary" @click="emit('ticket','出库',row)">出库</t-link>
        </template>
        <t-link theme="primary" @click="emit('trial',row)">试算</t-link>
      </t-space>
    </template>
    <template #empty><t-empty description="没有匹配的规格，请调整查询条件"/></template>
  </AdminListPage>
</template>
