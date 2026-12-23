<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ modelValue?: boolean; batch?: boolean; label?: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
const enabled = computed(() => props.modelValue === true);
function change(value: boolean | string | number) {
  emit('update:modelValue', value === true);
}
function toggle(event: KeyboardEvent) {
  if (!event.repeat) change(!enabled.value);
}
</script>

<template>
  <t-switch
    size="large"
    class="os-choice"
    :value="enabled"
    role="switch"
    :aria-checked="enabled"
    :aria-label="(label || (batch ? '所选规格' : '当前规格')) + '允许超卖'"
    tabindex="0"
    @change="change"
    @keydown.space.prevent="toggle"
    @keydown.enter.prevent="toggle"
  >
    <template #label="{ value }">
      <span v-if="value">是</span>
      <span v-else class="os-off-label">否</span>
    </template>
  </t-switch>
</template>

<style scoped>
.os-choice {
  --td-comp-size-xs: var(--td-comp-size-m);
  isolation: isolate;
}
.os-choice :deep(.t-switch__handle) {
  z-index: 1;
}
.os-choice :deep(.t-switch__content) {
  transition-property: opacity;
}
.os-off-label {
  color: var(--td-text-color-placeholder);
}
.os-choice:focus-visible {
  outline: 2px solid var(--td-brand-color);
  outline-offset: 3px;
}
</style>
