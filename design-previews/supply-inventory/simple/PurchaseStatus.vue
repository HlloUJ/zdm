<script setup lang="ts">
import { Tag as TTag } from 'tdesign-vue-next'
import { own, type StockType } from './stock'
import { purchaseLabel } from './distribution'

defineProps<{type:StockType}>()
</script>

<template>
  <TTag size="small" variant="light" :theme="type===own?'success':'primary'" data-purchase-status>{{purchaseLabel(type)}}</TTag>
</template>
