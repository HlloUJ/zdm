<template>
  <span v-if="isService && !fixedStepper" class="bo-fixed-quantity" :aria-label="label">1</span>
  <t-input-number
    v-else
    :model-value="isService ? 1 : modelValue"
    :disabled="isService"
    theme="row"
    :readonly="false"
    :min="1"
    :step="1"
    :decimal-places="0"
    role="group"
    :aria-label="label"
    :input-props="{ name: label }"
    @update:model-value="$emit('update:modelValue', $event)"
  />
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { Product } from '../bundleModel';
const props = defineProps<{ product: Product; modelValue: number; fixedStepper?: boolean }>();
defineEmits<{ 'update:modelValue': [value: number] }>();
const isService = computed(() => props.product.kind === '服务');
const label = computed(() => props.product.name + (isService.value ? '默认数量固定为1' : '默认数量'));
</script>
