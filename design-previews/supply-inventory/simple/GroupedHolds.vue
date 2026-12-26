<script setup lang="ts">
import { computed } from 'vue'
import { UserIcon } from 'tdesign-icons-vue-next'
import { useWorkspace } from './detailState'
import { sumHeld, contactText } from './detail'
import StaffPhone from './StaffPhone.vue'
import DetailCopy from './DetailCopy.vue'

const { info, byPerson, scope, active }=useWorkspace()
const people=computed(()=>{
  const all=info.value.orders
  return Array.from(new Set(all.map(o=>o.responsible))).map(person=>{
    const orders=all.filter(o=>o.responsible===person)
    return { person, orders, amount:sumHeld(orders), text:contactText(info.value.product,person,orders) }
  })
})
</script>
<template>
  <aside class="contact-panel" aria-label="订单负责人">
    <div class="rail-title"><UserIcon size="18px"/>订单负责人</div>
    <div v-for="{person,orders,amount,text} in people" :key="person.name" class="contact-row" :data-person="person.name">
      <div class="rail-line">
        <t-link theme="primary" href="#" :data-person-link="person.name"
          @click.prevent="byPerson(person.name)">{{person.name}}</t-link>
        <span class="detail-secondary">{{orders.length}} 笔 · 锁定 {{amount}}</span>
      </div>
      <StaffPhone :person="person"/>
      <div class="rail-line">
        <t-link href="#" theme="primary" @click.prevent="byPerson(person.name)"
          :disabled="active==='orders' && scope.order===person.name && !scope.owner && !scope.warehouse">查看订单</t-link>
        <DetailCopy :label="'复制'+person.name+'的核对信息'" text="复制核对信息" :value="text"/>
      </div>
    </div>
    <t-empty v-if="!people.length" description="暂无锁定订单"/>
  </aside>
</template>
