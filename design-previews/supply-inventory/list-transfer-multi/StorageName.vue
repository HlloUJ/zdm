<script setup lang="ts">
import type { StorageName } from './draft'

defineProps<{ storage:StorageName; inline?:boolean }>()
</script>

<template>
  <span v-if="storage.supplier && inline" class="alloc-storage inline">
    <span class="alloc-sub">供应商</span>
    <span class="storage-supplier">{{storage.supplier}}</span>
    <span class="alloc-sub">货物存放地</span>
    <span class="storage-site">{{storage.site}}</span>
  </span>
  <span v-else-if="storage.supplier" class="alloc-storage">
    <span class="storage-site">{{storage.site}}</span>
    <span class="storage-supplier alloc-sub">{{storage.supplier}}</span>
  </span>
  <span v-else-if="storage.tenant" class="tenant-name">{{storage.tenant}}<span> · </span><span>{{storage.site}}</span></span>
  <span v-else>{{storage.site}}</span>
</template>

<style scoped>
.alloc-storage {
  display:grid; grid-template-columns:minmax(0,1fr); gap:2px 8px;
  min-width:0; overflow-wrap:anywhere
}
.alloc-storage.inline { grid-template-columns:max-content minmax(0,1fr); align-items:baseline }
.inline .storage-site { font:var(--td-font-body-small); color:var(--ink) }
.storage-supplier, .storage-site { text-wrap:balance }
.alloc-origin-title .tenant-name > span:first-child { display:none }
.alloc-origin-title .tenant-name > span:last-child { display:block; margin-top:2px; font:var(--td-font-mark-medium) }
</style>
