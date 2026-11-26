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
      </div>
      <div v-if="priced || meta !== 'none' || product.unavailable" class="bh-member-meta">
        <template v-if="priced">
          <span class="bh-unit-price" :class="{ 'bh-missing': !product.price }">{{ product.price ? money(product.price) : '缺价' }}</span>
          <t-tag class="bh-source-status" size="small" variant="light"
            :title="(product.kind === '服务' ? '服务状态：' : '商品来源页签：') + product.sourceStatus"
            :theme="product.sourceStatus === '删除' || product.sourceStatus === '回收站' ? 'danger' : 'default'">{{ product.sourceStatus }}</t-tag>
          <span v-if="meta === 'both'">{{ product.kind }} · ID {{ product.id }}</span>
          <span v-else-if="meta === 'id'">ID {{ product.id }}</span>
        </template>
        <span v-else-if="meta === 'both'">{{ product.kind }} · {{ product.id }}</span>
        <span v-else-if="meta === 'kind'">{{ product.kind }}</span>
        <span v-else-if="meta === 'id'">ID {{ product.id }}</span>
        <t-tag v-if="!priced && product.unavailable" size="small" variant="light"
          :theme="product.unavailable === '已删除' ? 'danger' : 'warning'">{{ product.unavailable }}</t-tag>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { money, type Member } from './fixtures';
import ProductTitle from './ProductTitle.vue';
const props = withDefaults(defineProps<{
  member: Member; mode?: 'line' | 'tile' | 'small' | 'text';
  meta?: 'kind' | 'id' | 'both' | 'none'; showQuantity?: boolean; priced?: boolean;
}>(), { mode: 'line', meta: 'kind', showQuantity: true });
const product = computed(() => props.member.product);
</script>
