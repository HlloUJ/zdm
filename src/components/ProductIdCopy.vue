<template>
  <t-button
    v-if="/^\d+$/.test(String(value))"
    type="button"
    size="small"
    shape="square"
    variant="text"
    :theme="buttonTheme('reset')"
    :aria-label="`复制${kind} ID ${value}`"
    :title="`复制${kind} ID`"
    @click.stop="copyId"
    @keydown.enter.stop
    @keydown.space.stop
  >
    <template #icon><CopyIcon /></template>
  </t-button>
</template>

<script setup lang="ts">
import { CopyIcon } from 'tdesign-icons-vue-next';
import { adminFeedback } from '@/components/foundation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';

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
