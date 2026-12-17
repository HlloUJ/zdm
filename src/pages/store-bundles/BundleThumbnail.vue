<template>
  <img v-if="url" :src="url" alt="" draggable="false" />
  <img v-else-if="!product.image" src="@/pages/store-services/default-image.png" draggable="false" alt="" />
  <t-icon v-else :name="product.kind === '服务' ? 'tools' : 'component-grid'" aria-hidden="true" />
</template>
<script setup lang="ts">
import { ref, watch } from 'vue';
import { getAuthToken } from '@/services/http';
import type { Product } from './bundleModel';
const props = defineProps<{ product: Product }>();
const url = ref('');
watch(
  () => props.product.image,
  async (image, _old, onCleanup) => {
    url.value = '';
    if (!image) return;
    if (props.product.kind !== '服务') {
      url.value = image;
      return;
    }
    const request = new AbortController();
    let objectUrl = '';
    onCleanup(() => {
      request.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    });
    try {
      const response = await fetch((import.meta.env.VITE_API_BASE_URL ?? '/api') + image, {
        headers: { Authorization: 'Bearer ' + getAuthToken() },
        signal: request.signal,
      });
      if (response.ok) {
        const blob = await response.blob();
        if (!request.signal.aborted) url.value = objectUrl = URL.createObjectURL(blob);
      }
    } catch {
      /* An inaccessible image falls back to its product icon. */
    }
  },
  { immediate: true },
);
</script>
