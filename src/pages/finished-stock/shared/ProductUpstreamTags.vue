<template>
  <t-space size="small" align="center">
    <t-tag v-for="label in states" :key="label.source" size="small"
      :theme="label.state === 'selling' ? 'success' : label.state === 'purged' ? 'danger' : 'warning'"
      :variant="label.state === 'recycle' || label.state === 'purged' ? 'dark' : 'light'">
      {{ upstreamStateText(label) }}
    </t-tag>
  </t-space>
</template>

<script setup lang="ts">
import { upstreamStateText, type ProductUpstreamState } from '@/services/productUpstreamStates';
defineProps<{ states: ProductUpstreamState[] }>();
</script>
