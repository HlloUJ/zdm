<script setup lang="ts">
import { metrics, type Product } from './model'
defineProps<{p:Product}>()
const cols=[{colKey:'name',title:'存放地点',minWidth:142}, ...Object.entries(metrics).map(([colKey,title])=>({colKey,title,align:'right',width:96}))]
</script>
<template>
  <t-table :data="p.bins" :columns="cols" row-key="id" size="small">
    <template #free="{row}"><strong :class="{available:row.free>0}">{{row.free}}</strong></template>
  </t-table>
</template>
