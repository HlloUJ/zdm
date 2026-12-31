<script setup lang="ts">
import { computed } from 'vue'
import { numberText, type Sheet } from './model'
import Goods from '../Goods.vue'
const props=defineProps<{doc:Sheet; compact?:boolean}>()
const columns=computed(()=>[
  {colKey:'sku',title:'商品 / 销售规格',minWidth:230},
  {colKey:'count',title:props.doc.direction+'数量',align:'right',width:106},
  {colKey:'stock',title:'库存变化',align:'right',width:117},
  {colKey:'locked',title:'锁定变化',align:'right',width:114},
  {colKey:'free',title:'可售变化',align:'right',width:117},
])
</script>
<template>
 <t-table :columns="columns" :data="doc.lines.map(l=>({...l,sku:l.p.id}))" row-key="sku" :size="compact?'small':'medium'">
   <template #sku="{row}"><Goods :p="row.p" compact/></template>
   <template #count="{row}"><strong :class="row.ds>0?'success':'attention'">{{numberText(row.ds)}} {{row.p.unit}}</strong></template>
   <template #stock="{row}">{{row.stock-row.ds}} → {{row.stock}}</template>
   <template #locked="{row}">{{row.locked-row.dl}} → {{row.locked}}</template>
   <template #free="{row}"><span :class="{available:row.ds!==row.dl}">{{row.free-row.ds+row.dl}} → {{row.free}}</span></template>
 </t-table>
</template>
