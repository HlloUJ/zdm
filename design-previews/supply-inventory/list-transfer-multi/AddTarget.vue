<script setup lang="ts">
import { AddIcon } from 'tdesign-icons-vue-next'
import { useAllocation } from './draft'
const b=useAllocation()
</script>
<template>
  <t-link data-add-target theme="primary" hover="color" href="#" @click.prevent="b.openTarget()">
    <template #prefixIcon><AddIcon/></template>添加调入地点
  </t-link>
</template>
