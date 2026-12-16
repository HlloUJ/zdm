<script setup lang="ts">
import SingleLine from './SingleLine.vue';
import { checkoutFields, refined, compact, count, lines, note, owner, total } from './order';
import { money } from '@/pages/order/sales/cashier/model';
defineProps<{table?:boolean; foot?:boolean}>();
</script>
<template>
  <section class="goods">
    <div class="section-title"><h3>商品明细</h3><span>{{lines.length}} 款 · {{ count }} 件</span></div>
    <div :class="{matrix:table, scrollable:compact}" :tabindex="compact?0:undefined" :role="compact?'region':undefined" :aria-label="compact?'商品列表':undefined">
      <div v-if="table" class="line legend"><span>商品名称</span><span>规格</span><span>单价</span><span>数量</span><span>小计</span></div>
      <div v-for="item in lines" :key="item.id" class="line">
        <div class="identity">
          <img :src="item.photo" alt="" />
          <div v-if="refined" class="item-copy">
            <SingleLine class="item-name" :text="item.name"/>
            <p>{{item.specification}}</p>
            <p class="calculation">
              <span>{{money(item.cents)}} × {{item.quantity}}</span>
              <t-tag v-if="!item.specId" size="small" theme="warning" variant="light">手动添加</t-tag>
              <t-tag v-if="item.customized" size="small" theme="primary" variant="light">定制</t-tag>
            </p>
          </div>
          <div v-else><b>{{item.name}}</b>
            <t-tag v-if="!item.specId" size="small" theme="warning" variant="light">手动添加</t-tag>
            <t-tag v-if="item.customized" size="small" theme="primary" variant="light">定制</t-tag>
            <template v-if="!table"><p>{{item.specification}}</p><p>{{money(item.cents)}} × {{item.quantity}}</p></template></div>
        </div>
        <template v-if="table">
          <span>{{item.specification}}</span><span>{{money(item.cents)}}</span><span>{{item.quantity}}</span>
        </template>
        <b>{{money(item.cents*item.quantity)}}</b>
      </div>
    </div>
    <div v-if="!checkoutFields" class="meta">
      <div>订单负责人 <b>{{owner}}</b></div>
      <SingleLine v-if="refined" class="order-remark" prefix="备注：" :text="note"/>
      <div v-else>订单备注 <b>{{note}}</b></div>
    </div>
    <div v-if="foot" class="amount"><span>订单总价</span><strong>{{money(total)}}</strong></div>
  </section>
</template>
