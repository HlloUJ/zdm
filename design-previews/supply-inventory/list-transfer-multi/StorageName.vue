<script setup lang="ts">
import type { StorageName } from './draft'

defineProps<{ storage:StorageName }>()
</script>

<template>
  <span v-if="storage.supplier" class="alloc-storage">
    <span class="alloc-sub">供应商</span>
    <span class="storage-supplier"><span>{{storage.supplier}}</span><slot/></span>
    <span class="alloc-sub">货物存放地</span>
    <span class="alloc-sub storage-site">{{storage.site}}</span>
  </span>
  <template v-else>
    <span v-if="storage.tenant" class="tenant-name">{{storage.tenant}}<span> · </span><span>{{storage.site}}</span></span>
    <span v-else>{{storage.site}}</span>
    <slot/>
  </template>
</template>

<style scoped>
.alloc-storage {
  display:grid; grid-template-columns:max-content minmax(0,1fr);
  align-items:baseline; gap:2px 8px; min-width:0; overflow-wrap:anywhere
}
.storage-supplier { display:flex; flex-wrap:wrap; align-items:baseline; gap:0 10px }
.storage-supplier > span, .storage-site { text-wrap:balance }
.alloc-origin-title .tenant-name > span:first-child { display:none }
.alloc-origin-title .tenant-name > span:last-child { display:block; margin-top:2px; font:var(--td-font-mark-medium) }
</style>
