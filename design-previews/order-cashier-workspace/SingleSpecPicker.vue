<template>
  <t-radio-group v-model="selected" class="spec-picker-group" aria-label="选择规格">
    <SpecCards
      :specs="product.specs"
      :remaining="remaining"
      :order-spec-ids="orderSpecIds"
      :selected="selected"
      selectable
      @drag-start="(event, spec) => $emit('drag-start', event, spec)"
      @drag-end="$emit('drag-end')"
    />
  </t-radio-group>
</template>

<script setup lang="ts">
import SpecCards from './SpecCards.vue';
import type { Product, Spec } from './model';

defineProps<{ product: Product; remaining: (item: Spec) => number; orderSpecIds: ReadonlySet<string> }>();
const selected = defineModel<string | null>({ required: true });
defineEmits<{ 'drag-start': [event: DragEvent, spec: Spec]; 'drag-end': [] }>();
</script>
