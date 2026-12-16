<template>
  <span class="product-picture" aria-hidden="true">
    <img
      v-if="source || !('url' in picture) || !picture.url.includes('/cashier/services/')"
      :src="source || defaultProductImage"
      alt=""
      draggable="false"
    />
    <ToolsIcon v-else class="product-picture__icon" />
  </span>
</template>

<script setup lang="ts">
import { ToolsIcon } from 'tdesign-icons-vue-next';
import defaultProductImage from '@/pages/store-services/default-image.png';
import { useSalesOrderImage } from '@/composables/useSalesOrderImage';
import type { Picture } from './model';

const props = defineProps<{ picture: Picture }>();
const source = useSalesOrderImage(() => 'url' in props.picture ? props.picture.url : null);
</script>
