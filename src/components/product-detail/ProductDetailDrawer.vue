<script lang="ts">
import type { InjectionKey, Ref } from 'vue';

export const contentWidthKey: InjectionKey<Ref<number>> = Symbol('productDetailWidth');
</script>

<script setup lang="ts">
import { computed, provide, ref, watch } from 'vue';

const props = defineProps<{ visible: boolean; previewing?: boolean }>();
defineEmits<{ close: [] }>();
const contentWidth = ref(0);
provide(contentWidthKey, contentWidth);
watch(() => props.visible, visible => { if (!visible) contentWidth.value = 0; });

// Include the native Drawer and Card padding. The overlay always wins over the preferred width.
const size = computed(() => {
  const width = Math.max(640, contentWidth.value);
  return `min(calc(${width}px + 2 * (var(--td-comp-paddingLR-l) + var(--td-comp-paddingLR-xl))), calc(100% - 48px))`;
});
</script>

<template>
  <t-drawer :visible="visible" header="商品详情" placement="right" :size="size" :footer="false"
    :close-btn="true" :close-on-overlay-click="true" :close-on-esc-keydown="!previewing" @close="$emit('close')">
    <slot />
  </t-drawer>
</template>
