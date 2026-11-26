<template>
  <div class="bh-member" :class="'bh-member--' + mode">
    <span v-if="mode !== 'text'" class="bh-thumb" :class="{
      'bh-thumb--service': product.kind === '服务',
      'bh-thumb--part': product.kind === '配件',
      'bh-thumb--inactive': product.unavailable
    }" aria-hidden="true">
      <img v-if="product.image" :src="product.image" alt="">
      <t-icon v-else :name="product.icon || 'component-grid'" />
    </span>
    <div class="bh-member-copy">
      <div class="bh-member-title">
        <span>{{ product.name }}</span>
        <span v-if="showQuantity" class="bh-quantity">×{{ member.quantity }}</span>
      </div>
      <div v-if="meta !== 'none' || product.unavailable" class="bh-member-meta">
        <span v-if="meta === 'both'">{{ product.kind }} · {{ product.id }}</span>
        <span v-else-if="meta === 'kind'">{{ product.kind }}</span>
        <span v-else-if="meta === 'id'">ID {{ product.id }}</span>
        <t-tag v-if="product.unavailable" size="small" variant="light"
          :theme="product.unavailable === '已删除' ? 'danger' : 'warning'">{{ product.unavailable }}</t-tag>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { Member } from './fixtures';
const props = withDefaults(defineProps<{
  member: Member; mode?: 'line' | 'tile' | 'small' | 'text';
  meta?: 'kind' | 'id' | 'both' | 'none'; showQuantity?: boolean;
}>(), { mode: 'line', meta: 'kind', showQuantity: true });
const product = computed(() => props.member.product);
</script>
