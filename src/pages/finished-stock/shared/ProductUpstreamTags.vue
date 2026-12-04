<template>
  <t-space size="small" align="center" :style="{ marginInlineStart: offset + 'px' }">
    <t-tag v-for="label in states" :key="label.source" size="small"
      :theme="label.state === 'selling' ? 'success' : label.state === 'purged' ? 'danger' : 'warning'"
      :variant="label.state === 'recycle' ? 'dark' : 'light'">
      {{ upstreamStateText(label) }}
    </t-tag>
  </t-space>
</template>

<script setup lang="ts">
import { upstreamStateText, type ProductUpstreamState } from '@/services/productUpstreamStates';
defineProps<{ states: ProductUpstreamState[]; offset: number }>();
</script>
