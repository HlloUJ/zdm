<template>
  <span :class="{ 'bh-warning-text': !product.price && !unavailableState(product) }">{{ money(product.price) }}</span>
</template>
<script setup lang="ts">
import { money, unavailableState, type Product } from './bundleModel';
defineProps<{ product: Product }>();
</script>
