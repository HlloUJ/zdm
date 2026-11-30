<template>
  <div class="bh-actions bh-shelf-actions">
    <t-link
      v-for="action in shelfActions[bundle.shelf]"
      :key="action"
      :theme="buttonTheme(action)"
      hover="color"
      role="button"
      tabindex="0"
      @click="act(action)"
      @keydown.enter.prevent="act(action)"
      @keydown.space.prevent="act(action)"
    >
      {{ registry.functions[action].label }}
    </t-link>
  </div>
</template>
<script setup lang="ts">
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import registry from '@/components/foundation/actions/button-functions.json';
import { type Bundle, type BundleAction, type Shelf } from './bundleModel';
const props = defineProps<{ bundle: Bundle; direct?: boolean }>();
const emit = defineEmits<{ action: [type: BundleAction, bundle: Bundle] }>();
const shelfActions: Record<Shelf, BundleAction[]> = {
  warehouse: ['shelf', 'edit', 'delete'],
  selling: ['off-shelf', 'edit', 'delete'],
  recycle: ['restore-stock', 'purge'],
};
const act = (action: BundleAction) => emit('action', action, props.bundle);
</script>
