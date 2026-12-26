<script setup lang="ts">
import PriceSourceToggle from '@/pages/finished-stock/management/components/PriceSourceToggle.vue';
import { yuan, type Price } from './fixtures';
defineProps<{ price: Price; previous?: Price; changed?: boolean }>();
</script>
<template>
  <div v-if="price" class="amount-set" :class="{'changed':changed}">
    <span class="coefficient" :class="{accent:changed && previous?.rate!==price.rate}">{{price.rate.toFixed(2)}}</span>
    <span class="amount" :class="{accent:changed && previous?.amount!==price.amount}">{{yuan(price.amount)}}</span>
    <PriceSourceToggle readonly :available="false" :source="price.source" />
  </div>
  <span v-else class="meta">未定价</span>
</template>
