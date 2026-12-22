<script setup lang="ts">
defineProps<{ product: { manualEntry?: boolean; customized?: boolean } }>();
</script>

<template>
  <span v-if="product.manualEntry || product.customized" class="product-tags">
    <t-tag v-if="product.manualEntry" size="small" theme="warning" variant="light">手动添加</t-tag>
    <t-tag v-if="product.customized" size="small" theme="primary" variant="light">定制</t-tag>
  </span>
</template>
