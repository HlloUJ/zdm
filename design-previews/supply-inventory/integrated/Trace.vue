<script setup lang="ts">
import {computed,ref,watch} from 'vue'
import {AdminListPage, type ListFilter,type FilterValues} from '@/components/foundation'
import {sites,siteOptions,locks,flows,numberText,matches,type Product} from './model'
import Goods from '../Goods.vue'
const props=defineProps<{mode:string;initial?:string}>()
const emit=defineEmits(['open','ship','doc'])
const draft=ref<FilterValues>({ref:props.initial||''}),f=ref<FilterValues>({...draft.value})
const page=ref(1),size=ref(10)
const lockMode=computed(()=>props.mode==='lock')
const fields=computed<ListFilter[]>(()=>[
  {key:'item',label:'商品',searchScope:'商品名称、规格或规格编号'},
  {key:'site',label:'存放地点',kind:'select',options:siteOptions},
  {key:'ref',label:lockMode.value?'订单编号':'关联单号'},
])
function filter(clear=false){
 if(clear)draft.value={}
 f.value={...draft.value}
 page.value=1
}
watch(lockMode,()=>filter(true))
function hit(p:Product,site:number,ref:string) {
 return (f.value.site==null||f.value.site===site)&&matches(p,String(f.value.item||''))&&ref.includes(String(f.value.ref||'').trim())
}
const rows=computed(()=>lockMode.value?
 locks.filter(l=>hit(l.p,l.site,l.order)).map(l=>({...l,ref:l.order,key:l.order})):
 flows.filter(m=>hit(m.p,m.site,m.ref+' '+m.order)).map(m=>({...m,key:m.ref+m.time+m.p.id})))
const cols=computed(()=>[
 {colKey:'time',title:lockMode.value?'锁定时间':'变动时间',width:122},
 {colKey:'item',title:'商品 / 销售规格',width:243},
 {colKey:'site',title:'存放地点',width:130},
 {colKey:'ref',title:lockMode.value?'订单编号':'关联单号',width:156},
 ...(lockMode.value?[{colKey:'from',title:'下单门店',minWidth:115},{colKey:'cause',title:'锁定原因',width:113},
    {colKey:'qty',title:'锁定数量',align:'right',width:100}]:
    [{colKey:'kind',title:'变动类型',width:110},{colKey:'ds',title:'库存变动',align:'right',width:98},
    {colKey:'dl',title:'锁定变动',align:'right',width:98},{colKey:'free',title:'变动后可售',align:'right',width:116}]),
 {colKey:'operation',title:'操作',width:161}])
</script>
<template>
  <AdminListPage v-model:filter-values="draft" :filters="fields"
    :table-props="{rowKey:'key',columns:cols,data:rows,pagination:{current:page,pageSize:size,total:rows.length,pageSizeOptions:[10,20,50]}}"
    @page-change="p=>{page=p.pageSize===size?p.current:1;size=p.pageSize}" @reset="filter(true)" @search="filter()">
    <template #item="{row}"><Goods :p="row.p" compact/></template>
    <template #site="{row}">{{sites[row.site].name}}</template>
    <template #qty="{row}"><strong>{{row.qty}} {{row.p.unit}}</strong></template>
    <template #ds="{row}"><span :class="row.ds>0?'success':row.ds<0?'attention':''">{{numberText(row.ds)}}</span></template>
    <template #dl="{row}">{{numberText(row.dl)}}</template>
    <template #operation="{row}">
      <t-space>
        <t-link theme="primary" @click="emit('open',row.p,mode,row.site)">详情</t-link>
        <t-link v-if="lockMode" theme="primary" @click="emit('ship',row)">发货出库</t-link>
        <t-link v-else-if="row.ds" theme="primary" @click="emit('doc',row.ref)">查看单据</t-link>
      </t-space>
    </template>
    <template #empty><t-empty description="没有匹配的记录，请调整查询条件"/></template>
  </AdminListPage>
</template>
