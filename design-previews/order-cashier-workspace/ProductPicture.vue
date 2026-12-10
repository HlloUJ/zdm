<template>
  <div class="product-picture" aria-hidden="true">
    <img v-if="'url' in picture" :src="picture.url" alt="" draggable="false" />
    <div v-else-if="'bundle' in picture" class="product-picture__bundle">
      <img v-for="url in picture.bundle" :key="url" :src="url" alt="" draggable="false" />
    </div>
    <div v-else-if="'sprite' in picture" class="product-picture__sprite">
      <img :src="accessories" alt="" draggable="false" :style="spritePosition(picture.sprite)" />
    </div>
    <component v-else :is="picture.icon === 'install' ? ToolsIcon : VehicleIcon" class="product-picture__icon" />
  </div>
</template>

<script setup lang="ts">
import { ToolsIcon, VehicleIcon } from 'tdesign-icons-vue-next';
import accessories from '../bundle-home/assets/accessory-catalog.jpg';
import type { Picture } from './model';

defineProps<{ picture: Picture }>();

function spritePosition(index: number) {
  return { left: -(index % 3) * 100 + '%', top: -Math.floor(index / 3) * 100 + '%' };
}
</script>
