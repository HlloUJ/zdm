<template>
  <span v-if="amount" class="bh-money bh-price-body">{{ money(amount) }}</span>
  <t-tooltip v-else v-model:visible="showReason" placement="bottom" :content="missingReason">
    <span
      class="bh-missing bh-price-body"
      tabindex="0"
      :aria-description="missingReason"
      @focus="showReason = true"
      @blur="showReason = false"
      @keydown.esc="showReason = false"
      >无组合价</span
    >
  </t-tooltip>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';

import { money, total, type Member } from './bundleModel';
const props = defineProps<{ members: Member[] }>();
const amount = computed(() => total(props.members));
const missingReason = '部分商品缺价';
const showReason = ref(false);
</script>
