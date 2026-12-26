<script setup lang="ts">
import type { PricingLogRow } from '@/services/catalogPricingLogs';
import defaultImage from '@/pages/store-services/default-image.png';
defineProps<{ row: PricingLogRow; photo?: string; detail?: boolean }>();
</script>
<template>
  <div class="identity">
    <img class="log-cover" :src="photo || defaultImage" alt="" />
    <div>
      <div :class="detail ? 'product-title' : 'primary'">{{ row.name }}</div>
      <div class="meta">商品ID {{ row.productId }}</div>
    </div>
  </div>
</template>
<style scoped>
.identity { display:flex; align-items:center; gap:var(--td-comp-margin-m); min-height:48px; }
.log-cover { display:block; flex:none; width:var(--picture,40px); aspect-ratio:1; object-fit:cover; border-radius:var(--td-radius-default); }
.primary { color:var(--td-text-color-primary); font:var(--td-font-mark-medium); }
.product-title { font:var(--td-font-title-medium); }
.meta { color:var(--td-text-color-secondary); font:var(--td-font-body-small); margin-top:2px; }
.product-title + .meta { margin-top:4px; }
</style>
