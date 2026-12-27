<script setup lang="ts">
import DetailCopy from './DetailCopy.vue'
import type { Position } from './detail'
defineProps<{ position: Position }>()
</script>

<template>
  <div class="site-address">
    <span data-address>{{position.address || '暂未登记地址'}}</span>
    <DetailCopy v-if="position.address" class="address-copy" :label="'复制'+position.warehouse+'地址'" :value="position.address" />
  </div>
</template>

<style scoped>
.site-address { display:flex; align-items:flex-start; gap:var(--td-comp-margin-xs); }
.site-address > span { min-width:0; white-space:normal; overflow-wrap:anywhere; }
.address-copy { flex:none; }
</style>
