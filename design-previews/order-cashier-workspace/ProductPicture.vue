<template>
  <span class="product-picture" aria-hidden="true">
    <img
      v-if="'url' in picture"
      :src="picture.url"
      :style="picture.previewCrop ? { '--demo-photo-crop': picture.previewCrop } : undefined"
      alt=""
      draggable="false"
    />
    <span v-else-if="'sprite' in picture" class="product-picture__sprite">
      <img :src="accessories" alt="" draggable="false" :style="spritePosition(picture.sprite)" />
    </span>
    <component v-else :is="icons[picture.icon]" class="product-picture__icon" />
  </span>
</template>

<script setup lang="ts">
import { ShopIcon, ToolsIcon, VehicleIcon } from 'tdesign-icons-vue-next';
import accessories from '../bundle-home/assets/accessory-catalog.jpg';
import type { Picture } from './model';

defineProps<{ picture: Picture }>();

const icons = { install: ToolsIcon, delivery: VehicleIcon, product: ShopIcon };

function spritePosition(index: number) {
  return { left: -(index % 3) * 100 + '%', top: -Math.floor(index / 3) * 100 + '%' };
}
</script>
