<template>
  <img v-if="resolved" :src="resolved" :alt="alt" />
  <span v-else class="order-product__empty">暂无图片</span>
</template>

<script setup lang="ts">
import { useSalesOrderImage } from '@/composables/useSalesOrderImage';

const props = defineProps<{ src: string; alt: string }>();
const resolved = useSalesOrderImage(() => props.src);
</script>
