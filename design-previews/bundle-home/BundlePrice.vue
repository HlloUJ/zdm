<template>
  <span v-if="amount" class="bh-money" :class="{ 'bh-price-body': variant === '01' }">{{ money(amount) }}</span>
  <t-tooltip v-else-if="variant === '01'" v-model:visible="showReason" placement="bottom" :content="missingReason">
    <span class="bh-missing bh-price-body" tabindex="0" :aria-description="missingReason"
      @focus="showReason = true" @blur="showReason = false" @keydown.esc="showReason = false">无组合价</span>
  </t-tooltip>
  <span v-else class="bh-missing">部分商品缺价，无组合价</span>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { variant } from './preview-context';
import { money, total, type Member } from './fixtures';
const props = defineProps<{ members: Member[] }>();
const amount = computed(() => total(props.members));
const missingReason = '部分商品缺价';
const showReason = ref(false);
</script>
