<template>
  <div class="bh-member" :class="['bh-member--' + mode, { 'bh-member--priced': priced }]">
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
        <ProductTitle v-if="priced" :name="product.name" />
        <span v-else>{{ product.name }}</span>
        <span v-if="showQuantity" class="bh-quantity">×{{ member.quantity }}</span>
        <t-tag v-if="priced" size="small" variant="light" :theme="kindTags[product.kind].theme"
          :title="product.kind" :aria-label="product.kind">{{ kindTags[product.kind].text }}</t-tag>
      </div>
      <div v-if="priced || meta !== 'none' || product.unavailable" class="bh-member-meta">
        <template v-if="priced">
          <span class="bh-unit-price" :class="{ 'bh-missing': !product.price }">{{ product.price ? money(product.price) : '缺价' }}</span>
          <span v-if="meta === 'both' || meta === 'id'">ID {{ product.id }}</span>
        </template>
        <span v-else-if="meta === 'both'">{{ product.kind }} · {{ product.id }}</span>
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
import { money, type Member } from './fixtures';
import ProductTitle from './ProductTitle.vue';
const kindTags = {
  成品现货: { text: '成', theme: 'primary' },
  配件: { text: '配', theme: 'warning' },
  服务: { text: '服', theme: 'success' },
} as const;
const props = withDefaults(defineProps<{
  member: Member; mode?: 'line' | 'tile' | 'small' | 'text';
  meta?: 'kind' | 'id' | 'both' | 'none'; showQuantity?: boolean; priced?: boolean;
}>(), { mode: 'line', meta: 'kind', showQuantity: true });
const product = computed(() => props.member.product);
</script>
