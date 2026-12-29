<script setup lang="ts">
import { computed } from 'vue';
import type { Item } from './sample';
const props = defineProps<{ item: Item }>();
const crop = computed(() => {
  const { kind, tile } = props.item;
  if (kind === 'finished') return undefined;
  const slab = kind === 'slab';
  const x = slab ? 184 : 100, y = slab ? 104 : 100;
  const col = slab ? 2 : 3;
  return { width: (x*col) + '%', height: (slab ? 416 : 300) + '%',
    left: (-x*(tile % col) - (slab ? 42 : 0)) + '%',
    top: (-y*Math.floor(tile / col) - (slab ? 2 : 0)) + '%' };
});
</script>
<template>
  <span class="cost-photo"><img :src="item.photo" :alt="item.name" :style="crop" /></span>
</template>
<style scoped>
.cost-photo {
  display: block; position: relative; overflow: hidden; width: var(--photo, 48px); aspect-ratio: 1;
  flex: none; background: var(--td-bg-color-secondarycontainer); border-radius: var(--td-radius-medium);
}
.cost-photo img { display: block; width: 100%; height: 100%; max-width: none; position: absolute; object-fit: cover; }
</style>
