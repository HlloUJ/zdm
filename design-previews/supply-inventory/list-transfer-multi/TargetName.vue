<script setup lang="ts">
import { Edit1Icon, CloseIcon } from 'tdesign-icons-vue-next'
import { useAllocation, type Drop } from './draft'
defineProps<{ drop:Drop }>()
const b=useAllocation()
</script>
<template>
  <div class="alloc-place" :data-target="b.name(drop)">
    <div class="alloc-inline">
      <span class="alloc-strong" :title="drop.to.address">{{b.name(drop)}}</span>
      <t-button shape="square" size="small" variant="text" theme="default" :aria-label="'更换'+b.name(drop)" @click="b.openTarget(drop)">
        <template #icon><Edit1Icon/></template>
      </t-button>
      <t-button shape="square" size="small" variant="text" theme="default" :aria-label="'移除'+b.name(drop)" @click="b.remove(drop)">
        <template #icon><CloseIcon/></template>
      </t-button>
    </div>
  </div>
</template>
