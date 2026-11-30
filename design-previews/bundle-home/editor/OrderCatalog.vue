<template>
  <div v-if="products.length" class="bo-catalog" :class="'bo-catalog--' + mode">
    <article v-for="product in products" :key="product.id" class="bo-offer" :data-product="product.id">
      <OrderProduct :product="product" :large="mode === 'photos'" @detail="$emit('detail', $event)" />
      <ProductUnitPrice class="bo-offer-price" :product="product" />
      <t-button size="small" :variant="selected.has(product.id) ? 'text' : 'outline'" theme="default"
        :disabled="selected.has(product.id) || !!unavailableState(product)"
        :aria-label="(selected.has(product.id) ? '已选' : '加入') + product.name" @click="$emit('add', product)">
        {{ selected.has(product.id) ? '已选' : '加入' }}
      </t-button>
    </article>
  </div>
  <t-empty v-else description="暂无商品" />
</template>
<script setup lang="ts">
import { unavailableState, type Product } from '../fixtures';
import ProductUnitPrice from '../ProductUnitPrice.vue';
import OrderProduct from './OrderProduct.vue';
withDefaults(defineProps<{ products: Product[]; selected: Set<string>; mode?: 'rows' | 'photos' | 'compact' }>(), { mode: 'rows' });
defineEmits<{ add: [product: Product]; detail: [product: Product] }>();
</script>
