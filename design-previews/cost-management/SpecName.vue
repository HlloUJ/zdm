<script setup lang="ts">
import { labelOf, type Item } from './sample';
defineProps<{ item: Item; withId?: boolean }>();
</script>
<template>
  <div class="label-stack" v-if="item.kind === 'slab'">
    <span class="spec-title">{{ labelOf(item) }}</span>
    <span class="meta">{{ item.spec }}</span>
    <span v-if="withId" class="meta">商品ID {{ item.productId }}</span>
  </div>
  <div class="label-stack" v-else>
    <span class="spec-title">{{ item.spec }}</span>
    <span class="meta">{{ labelOf(item) }}</span>
  </div>
</template>
