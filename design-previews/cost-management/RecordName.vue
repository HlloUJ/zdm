<script setup lang="ts">
import Photo from './Photo.vue';
import type { Item } from './sample';
defineProps<{ item: Item; group?: boolean; noPhoto?: boolean }>();
</script>
<template>
  <div class="cost-name">
    <Photo v-if="!noPhoto" :item="item" />
    <div class="label-stack">
      <span class="product-title" :title="item.name">{{ item.name }}</span>
      <span class="meta">{{ group ? item.reference : '商品ID ' + item.productId }}</span>
    </div>
  </div>
</template>
