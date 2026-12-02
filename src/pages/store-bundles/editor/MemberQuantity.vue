<template>
  <span v-if="isService && !fixedStepper" class="bo-fixed-quantity" :aria-label="label">1</span>
  <t-input-number
    v-else
    :model-value="isService ? 1 : emptyDraft ? '' : modelValue"
    :disabled="isService"
    theme="row"
    :readonly="false"
    :min="1"
    :step="1"
    :decimal-places="0"
    role="group"
    :aria-label="label"
    :input-props="{ name: label }"
    @beforeinput.capture="preventZeroQuantity"
    @paste.capture="preventZeroQuantity"
    @input.capture="rejectInvalidInput"
    @update:model-value="updateQuantity"
    @blur="finishEditing"
    @enter="finishEditing"
  />
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { isPositiveIntegerQuantity, preventZeroQuantity } from '@/utils/quantityInput';
import type { Product } from '../bundleModel';
const props = defineProps<{ product: Product; modelValue: number; fixedStepper?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: number] }>();
const emptyDraft = ref(false);
const isService = computed(() => props.product.kind === '服务');
const label = computed(() => props.product.name + (isService.value ? '默认数量固定为1' : '默认数量'));
function rejectInvalidInput(event: Event) {
  const input = event.target;
  if (input instanceof HTMLInputElement && input.value && !isPositiveIntegerQuantity(input.value)) {
    input.value = emptyDraft.value ? '' : String(props.modelValue);
  }
}
function updateQuantity(value: number | string | undefined) {
  if (value == null || value === '') {
    emptyDraft.value = true;
    emit('update:modelValue', 1);
  } else if (isPositiveIntegerQuantity(value)) {
    emptyDraft.value = false;
    emit('update:modelValue', Number(value));
  }
}
function finishEditing() {
  emptyDraft.value = false;
}
</script>
