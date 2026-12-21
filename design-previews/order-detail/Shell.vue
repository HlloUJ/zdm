<script setup lang="ts">
import AdminBrand from '@/components/AdminBrand.vue'
import {Icon} from 'tdesign-icons-vue-next'
const menu = [
 ['商品管理','layers',['成品现货管理','配件管理','服务管理','组合套装管理']],
 ['客户管理','book'],['订单管理','order',['销售订单']],['价格配置','wallet'],
 ['供应商管理','shop'],['门店分类管理','folder'],['权限管理','secured',['员工管理','角色管理']]
] as const
</script>
<template>
<div class="admin-layout">
  <header class="top-nav" inert>
    <AdminBrand/><div class="store row"><Icon name="shop" size="24"/><div><strong>赵云的01号门店</strong> <Icon name="chevron-down"/><div class="minor">门店端 · 合伙人门店</div></div></div>
    <div class="top-actions"><Icon name="notification" size="18"/><div class="staff row"><img src="@/pages/order/sales/assets/cashier-mascot.png" alt="">赵云 <span>管理员</span></div><Icon name="logout"/>退出登录</div>
  </header>
  <div class="admin-shell">
    <aside class="side-nav">
      <div inert>
        <t-menu class="menu" value="订单管理" :expanded="['商品管理','权限管理']">
          <template v-for="[name,icon,sub] of menu" :key="name">
            <t-submenu v-if="sub" :title="name" :value="name">
              <template #icon><Icon :name="icon"/></template>
              <t-menu-item v-for="s of sub" :key="s" :value="s">{{s}}</t-menu-item>
            </t-submenu>
            <t-menu-item v-else :value="name"><template #icon><Icon :name="icon"/></template>{{name}}</t-menu-item>
          </template>
        </t-menu>
      </div>
      <slot name="review"/>
    </aside>
    <main class="page"><slot/></main>
  </div>
</div>
</template>
