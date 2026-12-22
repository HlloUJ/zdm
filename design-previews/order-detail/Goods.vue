<script setup lang="ts">
import {lines,money} from './model'
import {ref} from 'vue'
defineProps<{extended:boolean}>()
const photo=ref('')
const columns=[
 {colKey:'name',title:'商品信息',width:'31%'},
 {colKey:'spec',title:'规格'},
 {colKey:'price',title:'单价',align:'right',width:125},
 {colKey:'qty',title:'购买数量',align:'right',width:90},
 {colKey:'amount',title:'金额',align:'right',width:135},
 {colKey:'progress',title:'发货进度',width:145}
] as const
</script>
<template>
<div class="products">
<t-table row-key="id" :columns="[...columns]" :data="lines" table-layout="fixed">
  <template #name="{row}">
    <div class="row item">
      <button class="thumb" :aria-label="'查看'+row.name+'大图'" @click="photo=row.img"><img :src="row.img" alt=""></button>
      <div><strong>{{row.name}}</strong><div class="row minor">
      <span v-if="row.sku">{{row.sku}}</span><t-tag v-else size="small" theme="warning" variant="light">手动添加</t-tag>
      <t-tag v-if="row.custom" size="small" theme="primary" variant="light">定制</t-tag></div></div>
    </div>
  </template>
  <template #price="{row}">{{money(row.price)}}</template>
  <template #amount="{row}"><strong>{{money(row.price*row.qty)}}</strong></template>
  <template #progress="{row}">
    <t-tag v-if="row.service" size="small" variant="light">未开始</t-tag>
    <span v-else-if="extended && row.custom" class="success">已发 {{row.qty}} / 待发 0</span>
    <span v-else>已发 0 / 待发 {{row.qty}}</span>
  </template>
</t-table>
</div>
<t-image-viewer v-if="photo" :images="[photo]" :visible="true" @close="photo=''"/>
</template>
