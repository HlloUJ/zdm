<script setup lang="ts">
import { CheckCircleIcon, CircleIcon } from 'tdesign-icons-vue-next'
import { own, type StockType } from './stock'
import { purchaseLabel } from './distribution'

defineProps<{type:StockType}>()
</script>

<template>
  <span class="purchase-status" data-purchase-status>
    <CheckCircleIcon v-if="type===own" class="purchased" aria-hidden="true"/>
    <CircleIcon v-else class="reserved" aria-hidden="true"/>
    {{purchaseLabel(type)}}
  </span>
</template>

<style scoped>
.purchase-status {
  display:inline-flex;
  align-items:center;
  gap:var(--td-comp-margin-xs);
  vertical-align:middle;
  white-space:nowrap;
}
.purchase-status svg { font-size:var(--td-font-size-body-large); }
.purchased { color:var(--td-success-color); }
.reserved {
  color:var(--td-brand-color);
  /* Eight evenly spaced dashes on the icon's radius-10 circle. */
  stroke-dasharray:3 4.85;
  stroke-dashoffset:1.5;
}
</style>
