<template>
  <div v-if="atLimit || overLimit" class="stock-hint" :class="{ 'stock-hint--over': overLimit }" role="status">
    <ErrorCircleIcon v-if="overLimit" aria-hidden="true" />
    <InfoCircleIcon v-else aria-hidden="true" />
    <span>{{ overLimit ? '已超过可售数，可能会影响发货时效' : '已达可售数' }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { ErrorCircleIcon, InfoCircleIcon } from 'tdesign-icons-vue-next';

const props = defineProps<{ quantity: number; stock: number | null; allowOversell?: boolean }>();
const atLimit = computed(() => props.stock != null && props.quantity === props.stock);
const overLimit = computed(() => props.allowOversell && props.stock != null && props.quantity > props.stock);
</script>

<style scoped>
.stock-hint {
  grid-column: 2;
  justify-self: end;
  display: flex;
  gap: var(--td-comp-margin-xs);
  align-items: center;
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.stock-hint .t-icon { flex: none; width: 1.16em; height: 1.16em; }
.stock-hint--over { grid-column: 1 / -1; color: var(--td-warning-color-7); }
</style>
