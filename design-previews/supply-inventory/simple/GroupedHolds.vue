<script setup lang="ts">
import { computed } from 'vue'
import { Text as TText, type PrimaryTableCol } from 'tdesign-vue-next'
import { contactText, sumHeld, type Detail, type Hold, type Position, type Site } from './detail'
import DetailCopy from './DetailCopy.vue'
import StaffPhone from './StaffPhone.vue'

const props=defineProps<{ detail:Detail; site?:Site; narrow?:boolean }>()
type Line = {
  id:string; position:Position; order?:Hold; group:Hold[]; span:number
}
const rows=computed<Line[]>(()=>{
  if (props.site) {
    const list:Line[]=[]
    for(const position of props.site.positions) {
      const group=props.site.orders.filter(o=>o.position.key===position.key)
      if (!group.length) list.push({id:position.key,position,group,span:1})
      group.forEach((order,i)=>list.push({id:order.number,position,order,group,span:i===0?group.length:1}))
    }
    return list
  }
  const people=[...new Set(props.detail.orders.map(o=>o.responsible))]
  return people.flatMap(person=>{
    const group=props.detail.orders.filter(o=>o.responsible===person)
    return group.map((order,i)=>({id:order.number, order, position:order.position,group,span:i===0?group.length:1}))
  })
})
const byOwner:PrimaryTableCol[]=[
  {colKey:'owner',title:'货主',width:110},
  {colKey:'total',title:'总库存',width:80},
  {colKey:'held',title:'锁定库存',width:92},
  {colKey:'sale',title:'可售库存',width:92},
  {colKey:'number',title:'订单号',width:186},
  {colKey:'qty',title:'本单锁定',width:92},
  {colKey:'person',title:'订单负责人',width:110},
  {colKey:'phone',title:'负责人电话',width:171},
]
const byPerson:PrimaryTableCol[]=[
  {colKey:'contact',title:'订单负责人 / 电话',width:170},
  {colKey:'subtotal',title:'合计锁定',width:90},
  {colKey:'number',title:'订单号',width:184},
  {colKey:'qty',title:'本单锁定',width:90},
  {colKey:'place',title:'存放仓库',width:136},
  {colKey:'owner',title:'货主',width:108},
  {colKey:'message',title:'操作',width:144},
]
const compactColumns=computed<PrimaryTableCol[]>(()=>props.site ? [
  {colKey:'owner',title:'货主 / 库存',width:166},
  {colKey:'number',title:'订单号',width:178},
  {colKey:'qty',title:'本单锁定',width:84},
  {colKey:'contact',title:'订单负责人 / 电话',width:163},
] : [
  {colKey:'contact',title:'订单负责人 / 电话',width:167},
  {colKey:'number',title:'订单号',width:178},
  {colKey:'qty',title:'本单锁定',width:84},
  {colKey:'place',title:'存放仓库 / 货主',width:145},
])
function span({row,col}:{row:Line;col:{colKey?:string}}) {
  const grouped=props.site ? ['owner','total','held','sale'] : ['contact','subtotal','message']
  if (grouped.includes(col.colKey||'')) return {rowspan:row.span}
  if (!row.order && col.colKey==='number') return {colspan:props.narrow?3:4}
  return {}
}
</script>

<template>
  <t-table :data-grouped="site?'site':'person'" :data="rows" :columns="narrow?compactColumns:site?byOwner:byPerson" :size="narrow?'small':'medium'"
    row-key="id" :rowspan-and-colspan="span">
    <template #owner="{row}">
      <span :data-position="row.position.key">{{row.position.owner}}</span>
      <template v-if="narrow">
        <div class="detail-secondary">总库存 {{row.position.total}}</div>
        <div class="detail-secondary">锁定 {{row.position.locked}}，可售 <span :class="{'detail-zero': !row.position.available}">{{row.position.available}}</span></div>
      </template>
    </template>
    <template #total="{row}">{{row.position.total}}</template>
    <template #held="{row}">{{row.position.locked}}</template>
    <template #sale="{row}"><TText :theme="row.position.available===0?'warning':undefined">{{row.position.available}}</TText></template>
    <template #number="{row}">
      <span v-if="row.order" class="detail-number" :data-order="row.order.number">
        {{row.order.number}}<DetailCopy :label="'复制订单号 '+row.order.number" :value="row.order.number"/>
      </span>
      <span v-else class="detail-muted">暂无锁定订单</span>
    </template>
    <template #qty="{row}"><span v-if="row.order" data-order-qty>{{row.order.quantity}}</span></template>
    <template #person="{row}"><span v-if="row.order" data-responsible>{{row.order.responsible.name}}</span></template>
    <template #phone="{row}"><StaffPhone v-if="row.order" :person="row.order.responsible"/></template>
    <template #contact="{row}">
      <template v-if="row.order">
        <div data-responsible>{{row.order.responsible.name}}</div>
        <StaffPhone :person="row.order.responsible"/>
        <template v-if="narrow && !site">
          <div class="detail-secondary">{{row.group.length}} 笔订单，锁定 {{sumHeld(row.group)}}</div>
          <DetailCopy :value="contactText(detail.product,row.order.responsible,row.group)"
            :label="'复制'+row.order.responsible.name+'的核对信息'" text="复制核对信息"/>
        </template>
      </template>
    </template>
    <template #subtotal="{row}">{{sumHeld(row.group)}}<div class="detail-secondary">{{row.group.length}} 笔订单</div></template>
    <template #place="{row}">{{row.position.warehouse}}<div v-if="narrow" class="detail-secondary">{{row.position.owner}}</div></template>
    <template #message="{row}">
      <DetailCopy :value="contactText(detail.product,row.order.responsible,row.group)"
        :label="'复制'+row.order.responsible.name+'的核对信息'" text="复制核对信息"/>
    </template>
  </t-table>
</template>
