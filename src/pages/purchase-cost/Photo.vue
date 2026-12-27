<script setup lang="ts">
import defaultImage from '@/pages/store-services/default-image.png';
import type { Item } from './costRows';
defineProps<{ item: Item }>();
function fallback(event: Event) {
  const image = event.target as HTMLImageElement;
  if (image.getAttribute('src') !== defaultImage) image.src = defaultImage;
}
</script>
<template>
  <span class="cost-photo"><img :src="item.photo || defaultImage" :alt="item.name" @error="fallback" /></span>
</template>
<style scoped>
.cost-photo {
  display: block; position: relative; overflow: hidden; width: var(--photo, 48px); aspect-ratio: 1;
  flex: none; background: var(--td-bg-color-secondarycontainer); border-radius: var(--td-radius-medium);
}
.cost-photo img { display: block; width: 100%; height: 100%; max-width: none; position: absolute; object-fit: cover; }
</style>
