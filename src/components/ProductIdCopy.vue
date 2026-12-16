<template>
  <CopyIconButton
    v-if="/^\d+$/.test(String(value))"
    class="product-id-copy"
    :aria-label="`复制${kind} ID ${value}`"
    :title="`复制${kind} ID`"
    @click.stop="copyId"
    @keydown.enter.stop
    @keydown.space.stop
  />
</template>

<script setup lang="ts">
import { adminFeedback } from '@/components/foundation';
import CopyIconButton from './CopyIconButton.vue';

const props = defineProps<{ value: string | number; kind: '商品' | '规格' }>();

async function copyId() {
  try {
    await navigator.clipboard.writeText(String(props.value));
    adminFeedback.success('复制成功');
  } catch {
    adminFeedback.error('复制失败，请重试');
  }
}
</script>
