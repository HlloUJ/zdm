<script setup lang="ts">
import { computed } from 'vue'
import type { PrimaryTableCol } from 'tdesign-vue-next'
import { selectField, useWorkspace } from './detailState'
import DetailList from './DetailList.vue'
import DetailCopy from './DetailCopy.vue'
import StaffPhone from './StaffPhone.vue'
import PurchaseStatus from './PurchaseStatus.vue'

const props=defineProps<{ compact:boolean; narrow:boolean }>()
const { info, scope }=useWorkspace()
const fields=computed(()=>[
  {key:'order',label:'订单',searchScope:'订单号'},
  selectField('warehouse','发货地点',info.value.product.warehouses),
])
const orders=computed(()=>{
  const query=String(scope.value.order || '').trim().toLowerCase()
  const warehouse=scope.value.warehouse
  return info.value.orders.filter(o=>(!warehouse || o.position.warehouse===warehouse) &&
    o.number.toLowerCase().includes(query))
})
const columns=computed<PrimaryTableCol[]>(()=>props.narrow ? [
  {colKey:'number',title:'订单号',width:156},
  {colKey:'quantity',title:'锁定数量',width:74},
  {colKey:'place',title:'发货地点 / 装点猫购买',width:160},
  {colKey:'store',title:'订单门店',width:90},
  {colKey:'contact',title:'订单负责人 / 电话',width:134},
] : [
  {colKey:'number',title:'订单号',width:186},
  {colKey:'quantity',title:'锁定数量',width:92},
  {colKey:'place',title:'发货地点',width:132},
  {colKey:'stockType',title:'装点猫购买',width:120},
  {colKey:'store',title:'订单门店',width:128},
  {colKey:'person',title:'订单负责人',width:110},
  {colKey:'phone',title:'负责人电话',width:146},
])
</script>

<template>
  <DetailList pin-header :data="orders" :filters="fields" :columns="columns" row-key="number" :compact="compact" empty="该规格暂无锁定订单">
    <template #number="{row}">
      <span class="detail-number" :data-order="row.number">{{row.number}}<DetailCopy label="复制订单号" :value="row.number"/></span>
    </template>
    <template #quantity="{row}"><span data-order-qty>{{row.quantity}}</span></template>
    <template #place="{row}">
      {{row.position.warehouse}}
      <div v-if="narrow" class="detail-secondary"><PurchaseStatus :type="row.position.stockType"/></div>
      <div v-if="narrow && row.position.provider" class="detail-secondary">{{row.position.provider}}</div>
    </template>
    <template #stockType="{row}">
      <PurchaseStatus :type="row.position.stockType"/>
      <div v-if="row.position.provider" class="detail-secondary">{{row.position.provider}}</div>
    </template>
    <template #store="{row}"><span data-order-store>{{row.store}}</span></template>
    <template #contact="{row}">
      <div data-responsible>{{row.responsible.name}}</div>
      <StaffPhone :person="row.responsible"/>
    </template>
    <template #person="{row}"><span data-responsible>{{row.responsible.name}}</span></template>
    <template #phone="{row}"><StaffPhone :person="row.responsible"/></template>
  </DetailList>
</template>
