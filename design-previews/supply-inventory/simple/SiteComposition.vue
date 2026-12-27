<script setup lang="ts">
import { computed } from 'vue'
import { lookup } from '../receipt/locations'
import { own } from './stock'
import { purchaseLabel } from './distribution'
import type { Position } from './detail'

const props=defineProps<{position:Position}>()
const tenantType=computed(()=>lookup(props.position.providerKey)?.tenantType)
</script>

<template>
  <div class="purchase-info" :class="{purchased:position.stockType===own}" :data-purchase="position.key">
    <span>{{purchaseLabel(position.stockType)}}</span>
    <span v-if="position.provider" class="detail-secondary"> · {{position.provider}}<span v-if="tenantType">（{{tenantType}}）</span></span>
  </div>
</template>

<style scoped>
.purchase-info { overflow-wrap:anywhere; }
[data-part-of] {
  position:relative;
  padding-inline-start:var(--td-comp-paddingLR-xl);
}
[data-part-of]::before {
  content:'';
  position:absolute;
  inset-inline-start:var(--td-comp-margin-s);
  inset-block-start:calc((1lh - var(--td-size-4)) / 2);
  width:var(--td-size-4);
  height:var(--td-size-4);
  box-sizing:border-box;
  border:1.5px solid var(--td-text-color-secondary);
  border-radius:var(--td-radius-circle);
}
[data-part-of].purchased::before {
  border:0;
  background:var(--td-success-color);
}
</style>
