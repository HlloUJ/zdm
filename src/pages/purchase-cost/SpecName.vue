<script setup lang="ts">
import type { Item } from './costRows';
defineProps<{ item: Item; slab: boolean }>();
</script>
<template>
  <div class="label-stack" v-if="slab">
    <span class="spec-title">{{ item.code }}</span>
    <span class="meta">{{ item.spec }}</span>
  </div>
  <div class="label-stack" v-else>
    <span class="spec-title">{{ item.spec }}</span>
    <span class="meta">{{ item.code }}</span>
  </div>
</template>
