<script setup lang="ts">
import { computed } from 'vue'
import { CloseIcon } from 'tdesign-icons-vue-next'
import { useAllocation, type Drop } from './draft'
import StorageName from './StorageName.vue'

const props=defineProps<{ drop:Drop }>()
const b=useAllocation()
const label=computed(()=>b.targetLabel(props.drop))
</script>
<template>
  <div class="alloc-place-info" :data-target="b.name(drop)">
    <div class="alloc-identity">
      <span class="alloc-strong" :title="label"><StorageName :storage="b.targetStorage(drop)" inline/></span>
      <div class="site-address" :title="drop.to.address"><span>{{drop.to.address}}</span></div>
    </div>
    <div class="alloc-subtotal">
      <span class="alloc-sub">小计</span> <b>{{b.atTarget(drop)}}</b>
    </div>
    <t-button shape="square" size="small" variant="text" theme="default" :aria-label="'移除'+label" @click="b.remove(drop)">
      <template #icon><CloseIcon/></template>
    </t-button>
  </div>
</template>
