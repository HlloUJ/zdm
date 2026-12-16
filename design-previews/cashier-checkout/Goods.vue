<script setup lang="ts">
import { count, lines, note, owner, total } from './order';
import { money } from '@/pages/order/sales/cashier/model';
defineProps<{table?:boolean; foot?:boolean}>();
</script>
<template>
  <section class="goods">
    <div class="section-title"><h3>商品明细</h3><span>{{lines.length}} 款 · {{ count }} 件</span></div>
    <div :class="{matrix:table}">
      <div v-if="table" class="line legend"><span>商品名称</span><span>规格</span><span>单价</span><span>数量</span><span>小计</span></div>
      <div v-for="item in lines" :key="item.id" class="line">
        <div class="identity">
          <img :src="item.photo" alt="" />
          <div><b>{{item.name}}</b><template v-if="!table"><p>{{item.specification}}</p><p>{{money(item.cents)}} × {{item.quantity}}</p></template></div>
        </div>
        <template v-if="table">
          <span>{{item.specification}}</span><span>{{money(item.cents)}}</span><span>{{item.quantity}}</span>
        </template>
        <b>{{money(item.cents*item.quantity)}}</b>
      </div>
    </div>
    <div class="meta"><div>订单负责人 <b>{{owner}}</b></div><div>订单备注 <b>{{note}}</b></div></div>
    <div v-if="foot" class="amount"><span>订单总价</span><strong>{{money(total)}}</strong></div>
  </section>
</template>
