<script setup lang="ts">
import { CloseIcon, LocationIcon } from 'tdesign-icons-vue-next'
import { useAllocation, type Drop } from './draft'
defineProps<{ drop:Drop; invalid:boolean }>()
const b=useAllocation()
</script>
<template>
  <div class="alloc-place-info" :data-target="b.name(drop)">
    <span class="alloc-strong" :title="b.name(drop)">{{b.name(drop)}}</span>
    <div class="site-address" :title="drop.to.address"><LocationIcon/><span>{{drop.to.address}}</span></div>
    <div class="alloc-subtotal"><span class="alloc-sub">小计</span> {{invalid?'—':b.atTarget(drop)+' '+b.unit}}</div>
    <t-button shape="square" size="small" variant="text" theme="default" :aria-label="'移除'+b.name(drop)" @click="b.remove(drop)">
      <template #icon><CloseIcon/></template>
    </t-button>
  </div>
</template>
