<script setup lang="ts">
import { computed } from 'vue'
import type { PrimaryTableCol } from 'tdesign-vue-next'
import type { Hold } from './detail'
import DetailCopy from './DetailCopy.vue'
import StaffPhone from './StaffPhone.vue'

const props=defineProps<{ orders: Hold[]; single?: boolean; compact?: boolean; narrow?:boolean }>()
const columns=computed<PrimaryTableCol[]>(()=>props.narrow ? [
  {colKey:'number',title:'订单号',width:178},
  {colKey:'quantity',title:'锁定数量',width:85},
  props.single ? {colKey:'owner',title:'货主',width:125} : {colKey:'place',title:'存放仓库 / 货主',width:145},
  {colKey:'contact',title:'订单负责人 / 电话',width:168},
] : [
  {colKey:'number',title:'订单号',width:191},
  {colKey:'quantity',title:'锁定数量',width:100},
  ...(props.single ? [] : [{colKey:'place',title:props.compact?'存放仓库 / 货主':'存放仓库',width:165}]),
  ...(props.compact ? [] : [{colKey:'owner',title:'货主',width:124}]),
  {colKey:'person',title:'订单负责人',width:114},
  {colKey:'phone',title:'负责人电话',width:175},
])
</script>

<template>
  <t-table data-orders :data="orders" :columns="columns" row-key="number" :size="compact || narrow?'small':'medium'" hover>
    <template #number="{row}">
      <span class="detail-number" :data-order="row.number">{{row.number}}<DetailCopy :label="'复制订单号 '+row.number" :value="row.number"/></span>
    </template>
    <template #quantity="{row}"><span data-order-qty>{{row.quantity}}</span></template>
    <template #place="{row}">{{row.position.warehouse}}<div v-if="compact || narrow" class="detail-secondary">{{row.position.owner}}</div></template>
    <template #owner="{row}">{{row.position.owner}}</template>
    <template #contact="{row}">
      <div data-responsible>{{row.responsible.name}}</div>
      <StaffPhone :person="row.responsible"/>
    </template>
    <template #person="{row}"><span data-responsible>{{row.responsible.name}}</span></template>
    <template #phone="{row}"><StaffPhone :person="row.responsible"/></template>
  </t-table>
</template>
