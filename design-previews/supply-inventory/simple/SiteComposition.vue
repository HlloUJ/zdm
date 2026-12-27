<script setup lang="ts">
import { computed } from 'vue'
import { lookup } from '../receipt/locations'
import { own } from './stock'
import type { Position } from './detail'

const props=defineProps<{position:Position}>()
const tenantType=computed(()=>lookup(props.position.providerKey)?.tenantType)
</script>

<template>
  <div class="purchase-info" :data-purchase="position.key">
    <span>{{position.stockType===own?'已购买':'未购买'}}</span>
    <span v-if="position.provider" class="detail-secondary"> · {{position.provider}}<span v-if="tenantType">（{{tenantType}}）</span></span>
  </div>
</template>

<style scoped>
.purchase-info { overflow-wrap:anywhere; }
</style>
