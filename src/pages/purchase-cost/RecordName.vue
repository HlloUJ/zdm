<script setup lang="ts">
import Photo from './Photo.vue';
import type { Item } from './costRows';
defineProps<{ item: Item }>();
</script>
<template>
  <div class="cost-name">
    <Photo :item="item" />
    <div class="label-stack">
      <span class="product-title" :title="item.name">{{ item.name }}</span>
      <span class="meta">{{ '商品ID ' + item.productId }}</span>
    </div>
  </div>
</template>
