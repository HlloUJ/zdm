<script setup lang="ts">
import { computed } from 'vue'
import type { PrimaryTableCol } from 'tdesign-vue-next'
import { useWorkspace } from './detailState'
import DetailList from './DetailList.vue'
import DetailCopy from './DetailCopy.vue'
import StaffPhone from './StaffPhone.vue'

const props=defineProps<{ compact:boolean; narrow:boolean }>()
const { info, matches, filters, scope }=useWorkspace()
const fields=computed(()=>[{key:'order',label:'订单',searchScope:'订单号/负责人'},...filters.value])
const orders=computed(()=>{
  const query=String(scope.value.order || '').trim().toLowerCase()
  return info.value.orders.filter(o=>matches(o.position) &&
    (!query || o.number.toLowerCase().includes(query) || o.responsible.name.includes(query)))
})
const columns=computed<PrimaryTableCol[]>(()=>props.narrow ? [
  {colKey:'number',title:'订单号',width:180},
  {colKey:'quantity',title:'锁定数量',width:82},
  {colKey:'place',title:'存放位置 / 库存类型',width:140},
  {colKey:'contact',title:'订单负责人 / 电话',width:168},
] : [
  {colKey:'number',title:'订单号',width:206},
  {colKey:'quantity',title:'锁定数量',width:106},
  {colKey:'place',title:'存放位置',width:152},
  {colKey:'stockType',title:'库存类型',width:144},
  {colKey:'person',title:'订单负责人',width:122},
  {colKey:'phone',title:'负责人电话',width:184},
])
</script>

<template>
  <DetailList :data="orders" :filters="fields" :columns="columns" row-key="number" :compact="compact" empty="该规格暂无锁定订单">
    <template #number="{row}">
      <span class="detail-number" :data-order="row.number">{{row.number}}<DetailCopy :label="'复制订单号 '+row.number" :value="row.number"/></span>
    </template>
    <template #quantity="{row}"><span data-order-qty>{{row.quantity}}</span></template>
    <template #place="{row}">
      {{row.position.warehouse}}
      <div v-if="narrow" class="detail-secondary">{{row.position.stockType}}</div>
      <div v-if="narrow && row.position.provider" class="detail-secondary">{{row.position.provider}}</div>
    </template>
    <template #stockType="{row}">
      {{row.position.stockType}}
      <div v-if="row.position.provider" class="detail-secondary">{{row.position.provider}}</div>
    </template>
    <template #contact="{row}">
      <div data-responsible>{{row.responsible.name}}</div>
      <StaffPhone :person="row.responsible"/>
    </template>
    <template #person="{row}"><span data-responsible>{{row.responsible.name}}</span></template>
    <template #phone="{row}"><StaffPhone :person="row.responsible"/></template>
  </DetailList>
</template>
