<script setup lang="ts">
import { computed } from 'vue'
import { lookup } from '../receipt/locations'
import PurchaseStatus from './PurchaseStatus.vue'
import type { Position } from './detail'

const props=defineProps<{position:Position}>()
const tenantType=computed(()=>lookup(props.position.providerKey)?.tenantType)
</script>

<template>
  <div class="purchase-info" :data-purchase="position.key">
    <PurchaseStatus :type="position.stockType"/>
    <slot name="quantity"/>
    <span v-if="position.provider" class="detail-secondary"><span class="provider-separator"> · </span><span class="provider">{{position.provider}}</span><span v-if="tenantType">（{{tenantType}}）</span></span>
  </div>
</template>

<style scoped>
.purchase-info { overflow-wrap:anywhere; }
[data-part-of] .provider { display:inline-block; max-width:100%; }
@container (max-width:580px) {
  [data-part-of] .detail-secondary { display:block; }
  [data-part-of] .provider-separator { display:none; }
}
</style>
