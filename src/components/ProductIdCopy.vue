<template>
  <button
    v-if="/^\d+$/.test(String(value))"
    type="button"
    class="product-id-copy"
    :aria-label="`复制${kind} ID ${value}`"
    :title="`复制${kind} ID`"
    @click.stop="copyId"
    @keydown.enter.stop
    @keydown.space.stop
  >
    <svg width="1em" height="1em" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.25" aria-hidden="true">
      <path d="M4 11H2V2h9v2" stroke-linejoin="round" />
      <rect x="5.5" y="5.5" width="8.5" height="8.5" rx="1" />
    </svg>
  </button>
</template>

<script setup lang="ts">
import { adminFeedback } from '@/components/foundation';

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

<style scoped>
.product-id-copy {
  display: inline-flex;
  vertical-align: middle;
  margin-inline-start: 0.25em;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  cursor: pointer;
}
</style>
