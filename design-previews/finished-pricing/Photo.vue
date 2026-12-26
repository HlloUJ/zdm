<script setup lang="ts">
import type { Spec } from './fixtures';
defineProps<{ item: Spec['style'] }>();
defineEmits<{ zoom: [item: Spec['style']] }>();
</script>
<template>
  <button class="price-photo" type="button" :aria-label="'放大查看' + item.name" @click.stop="$emit('zoom', item)">
    <img :src="item.image" :alt="item.name + '餐桌'" />
  </button>
</template>
<style scoped>
.price-photo {
  display: block;
  flex: none;
  padding: 0;
  border: 0;
  border-radius: var(--td-radius-medium);
  overflow: hidden;
  background: var(--td-bg-color-secondarycontainer);
  cursor: zoom-in;
}
.price-photo img { display: block; width: 100%; height: 100%; object-fit: cover; }
.price-photo:focus-visible { outline: 2px solid var(--td-brand-color); outline-offset: 3px; }
</style>
