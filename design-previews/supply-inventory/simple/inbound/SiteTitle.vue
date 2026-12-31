<script setup lang="ts">
import { LocationIcon, ArrowRightIcon } from 'tdesign-icons-vue-next'
import {subtotal, type ReceiptRow} from '../receiptBatch'
defineProps<{row:ReceiptRow;hideAddress?:boolean;hideStock?:boolean; hideChanges?:boolean}>()
</script>
<template>
  <span class="site-title">
    <span class="site-label">
      <strong>{{row.name}}</strong><span v-if="row.added" class="new-indicator">新增</span>
    </span>
    <span v-if="!hideStock" class="site-stock">
      库存 <span data-current-qty>{{row.total}}</span>
      <template v-if="!hideChanges && subtotal(row) && Number.isSafeInteger(row.total+subtotal(row))">
        <ArrowRightIcon/><b data-new-qty>{{row.total+subtotal(row)}}</b>
      </template>
    </span>
    <span v-if="!hideAddress && row.address" class="site-address"><LocationIcon/>{{row.address}}</span>
  </span>
</template>
<style scoped>
.site-title {display:grid;flex:1;align-items:baseline;grid-template-columns:minmax(0,1fr) auto;gap:4px 8px;text-align:left;min-width:0;overflow-wrap:anywhere}
.site-label {display:flex;gap:8px;align-items:center}
.site-label strong {font:var(--td-font-mark-medium);color:var(--td-text-color-primary)}
.new-indicator {font:var(--td-font-body-small);color:var(--td-brand-color);white-space:nowrap}
.site-stock,.site-address {display:flex;align-items:center;gap:4px;font:var(--td-font-body-small);color:var(--td-text-color-secondary)}
.site-stock {white-space:nowrap}
.site-stock span,.site-stock b {font:var(--td-font-mark-medium);color:var(--td-text-color-primary)}
.site-stock b {color:var(--td-brand-color)}
.site-address {grid-column:1/-1;align-items:flex-start}
.site-address svg {flex:none;margin-top:2px}
@media(max-width:490px) { .site-title {grid-template-columns:minmax(0,1fr)} }
</style>
