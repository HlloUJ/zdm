<template>
  <t-tag :theme="enabled ? 'success' : 'default'" variant="light" size="small">{{ enabled ? '已启用' : '已停用' }}</t-tag>
</template>
<script setup lang="ts">
defineProps<{ enabled: boolean }>();
</script>
