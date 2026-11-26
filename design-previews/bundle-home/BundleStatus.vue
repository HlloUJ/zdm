<template>
  <t-tag :theme="shelf === 'selling' ? 'success' : 'default'" variant="light" size="small">{{ shelf === 'selling' ? '已启用' : '已停用' }}</t-tag>
</template>
<script setup lang="ts">
import type { Shelf } from './fixtures';
defineProps<{ shelf: Shelf }>();
</script>
