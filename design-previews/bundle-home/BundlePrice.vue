<template>
  <span v-if="amount" class="bh-money">{{ money(amount) }}</span>
  <span v-else class="bh-missing">部分商品缺价，无组合价</span>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { money, total, type Member } from './fixtures';
const props = defineProps<{ members: Member[] }>();
const amount = computed(() => total(props.members));
</script>
