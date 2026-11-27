<template>
  <span v-if="product.kind === '服务'" class="bo-fixed-quantity" :aria-label="product.name + '默认数量固定为1'">1</span>
  <t-input-number v-else :model-value="modelValue" theme="row" :readonly="false" :min="1" :step="1" :decimal-places="0"
    role="group" :aria-label="label" :input-props="{ name: label }"
    @update:model-value="value => $emit('update:modelValue', value)" />
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { Product } from '../fixtures';
const props = defineProps<{ product: Product; modelValue: number }>();
defineEmits<{ 'update:modelValue': [value: number] }>();
const label = computed(() => props.product.name + '默认数量');
</script>
