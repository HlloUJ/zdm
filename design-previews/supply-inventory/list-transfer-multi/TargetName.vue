<script setup lang="ts">
import { BuildingIcon, CloseIcon, ShopIcon, StoreIcon } from 'tdesign-icons-vue-next'
import { useAllocation, type Drop } from './draft'

defineProps<{ drop:Drop; invalid:boolean }>()
const b=useAllocation()
const icons={装点猫仓库:StoreIcon,装点猫门店:ShopIcon,供应商:BuildingIcon}
</script>
<template>
  <div class="alloc-place-info" :data-target="b.name(drop)">
    <component :is="icons[drop.to.place]" class="alloc-place-icon" role="img" :aria-label="drop.to.place"/>
    <span class="alloc-strong" :title="b.name(drop)">{{b.name(drop)}}</span>
    <div class="alloc-subtotal">
      <span class="alloc-sub">小计</span> <b>{{invalid?'—':b.atTarget(drop)}}</b>
    </div>
    <t-button shape="square" size="small" variant="text" theme="default" :aria-label="'移除'+b.name(drop)" @click="b.remove(drop)">
      <template #icon><CloseIcon/></template>
    </t-button>
    <div class="site-address" :title="drop.to.address"><span>{{drop.to.address}}</span></div>
  </div>
</template>
