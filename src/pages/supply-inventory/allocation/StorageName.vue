<script setup lang="ts">
import type { StorageName } from './draft'

defineProps<{ storage:StorageName }>()
</script>

<template>
  <span v-if="storage.supplier || storage.tenant" class="alloc-storage">
    <span class="storage-site">{{storage.site}}</span>
    <span class="storage-supplier alloc-sub">{{storage.supplier || storage.tenant}}</span>
  </span>
  <span v-else>{{storage.site}}</span>
</template>

<style scoped>
.alloc-storage {
  display:grid; grid-template-columns:minmax(0,1fr); gap:2px;
  min-width:0; overflow-wrap:anywhere
}
.storage-supplier, .storage-site { text-wrap:balance }
</style>
