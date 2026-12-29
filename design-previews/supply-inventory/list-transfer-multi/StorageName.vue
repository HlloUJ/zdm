<script setup lang="ts">
import type { StorageName } from './draft'

defineProps<{ storage:StorageName; inline?:boolean }>()
</script>

<template>
  <span v-if="storage.supplier" class="alloc-storage" :class="{ inline }">
    <span class="alloc-sub">供应商</span>
    <span class="storage-supplier"><span>{{storage.supplier}}</span><slot/></span>
    <span class="alloc-sub">货物存放地</span>
    <span class="storage-site">{{storage.site}}</span>
  </span>
  <template v-else>
    <span v-if="storage.tenant" class="tenant-name">{{storage.tenant}}<span> · </span><span>{{storage.site}}</span></span>
    <span v-else>{{storage.site}}</span>
    <slot/>
  </template>
</template>

<style scoped>
.alloc-storage {
  display:grid; grid-template-columns:minmax(0,1fr); gap:2px 8px;
  min-width:0; overflow-wrap:anywhere
}
.alloc-storage.inline { grid-template-columns:max-content minmax(0,1fr); align-items:baseline }
.alloc-storage:not(.inline) .storage-supplier { margin-bottom:4px }
.storage-site { font:var(--td-font-body-small); color:var(--ink) }
.storage-supplier { display:flex; flex-wrap:wrap; align-items:baseline; gap:0 10px }
.storage-supplier > span, .storage-site { text-wrap:balance }
.alloc-origin-title .tenant-name > span:first-child { display:none }
.alloc-origin-title .tenant-name > span:last-child { display:block; margin-top:2px; font:var(--td-font-mark-medium) }
</style>
