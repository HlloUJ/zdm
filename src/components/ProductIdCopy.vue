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
    <svg
      width="1em"
      height="1em"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <path d="M4 16a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3h9a3 3 0 0 1 3 3" />
      <rect x="4" y="4" width="15" height="15" rx="3" />
      <path d="M8 9h7m-7 4h5" />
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
  color: var(--td-text-color-placeholder);
  font: inherit;
  cursor: pointer;
}
</style>
