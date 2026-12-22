<script setup lang="ts">
import {money, type Order} from './data';
import { LocationIcon, UserIcon } from 'tdesign-icons-vue-next';
defineProps<{order:Order, plan:number}>();
</script>
<template>
  <section class="check" :class="'v'+plan" aria-label="订单信息">
    <div class="identity"><strong>{{order.number}}</strong><t-tag theme="primary" variant="light">已确认</t-tag></div>
    <div class="person"><UserIcon/><span>客户</span><b>{{order.customerName}}</b><b>{{order.phone}}</b></div>
    <div class="address"><LocationIcon/><span>{{order.address}}</span></div>
    <div class="meta"><span>负责人 {{order.ownerName}}</span><span>{{order.createdAt.slice(0,10)}} 下单</span></div>
    <div v-if="plan!==5" class="goods">
      <div v-for="l in order.lines" :key="l.id"><span>{{l.name}}</span><span>× {{l.quantity}}</span></div>
    </div>
    <t-table v-else row-key="id" :data="order.lines" :columns="[
      {colKey:'name',title:'商品名称'},{colKey:'specification',title:'销售规格'},
      {colKey:'quantity',title:'数量',width:68,align:'right'},{colKey:'amount',title:'金额',width:126,align:'right'}]">
      <template #amount="{row}">{{money(row.amount)}}</template>
    </t-table>
    <div class="totals">
      <div>成交金额<b>{{money(order.total)}}</b></div>
      <div>已收<b>{{money(order.received)}}</b></div>
      <div class="due">待收<strong>{{money(order.outstanding)}}</strong></div>
    </div>
  </section>
</template>
