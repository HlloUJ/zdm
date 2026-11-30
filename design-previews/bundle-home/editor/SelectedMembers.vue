<template>
  <section class="bo-selected" :class="{ 'bo-selected--strip': strip }" aria-label="已选商品">
    <h3 class="bo-heading">已选商品 <small>{{ members.length }} 款</small></h3>
    <div v-if="members.length" class="bo-chosen-list">
      <article v-for="member in members" :key="member.product.id" class="bo-chosen" :data-member="member.product.id">
        <OrderProduct :product="member.product" secondary="none" @detail="$emit('detail', $event)" />
        <ProductUnitPrice class="bo-chosen-price" :product="member.product" />
        <div class="bo-chosen-controls">
          <span class="bo-qty-label">数量</span>
          <MemberQuantity :product="member.product" :model-value="member.quantity"
            @update:model-value="value => $emit('quantity', member.product, value)" />
          <t-link theme="default" :aria-label="'移除' + member.product.name" @click="$emit('remove', member.product)">移除</t-link>
        </div>
      </article>
    </div>
    <p v-else class="bo-no-members">尚未选择商品</p>
  </section>
</template>
<script setup lang="ts">
import type { Member, Product } from '../fixtures';
import ProductUnitPrice from '../ProductUnitPrice.vue';
import MemberQuantity from './MemberQuantity.vue';
import OrderProduct from './OrderProduct.vue';
defineProps<{ members: Member[]; strip?: boolean }>();
defineEmits<{ remove: [product: Product]; detail: [product: Product]; quantity: [product: Product, value: number] }>();
</script>
