<template>
  <div
    class="bo-product"
    :class="{ 'bo-product--photo': large && product.image, 'bo-product--inactive': hint }"
    :title="hint"
  >
    <span
      v-if="part !== 'name'"
      class="bo-thumb"
      :class="{ 'bo-thumb--service': product.kind === '服务' }"
      aria-hidden="true"
    >
      <BundleThumbnail :product="product" />
    </span>
    <template v-if="showStatusTags">
      <t-tag v-if="product.sourceStatus === '已售完'" theme="warning" variant="light" size="small">已售完</t-tag>
      <t-tag v-if="!product.price" :theme="hint ? 'default' : 'warning'" variant="light" size="small">{{
        missingPriceText
      }}</t-tag>
    </template>
    <div v-if="part !== 'thumbnail'" class="bo-copy">
      <ProductTitle
        v-if="twoLineTitle"
        :name="product.name"
        :reason="hint"
        :clickable="isStockProduct(product)"
        two-lines
      />
      <ProductTitle
        v-else-if="part === 'name'"
        :name="product.name"
        :reason="hint"
        :clickable="isStockProduct(product)"
        fit-column
        @activate="$emit('detail', product)"
      />
      <button
        v-else-if="isStockProduct(product)"
        type="button"
        class="bh-detail-link bo-name"
        :title="hint || product.name"
        @click="$emit('detail', product)"
      >
        {{ product.name }}
      </button>
      <span v-else class="bo-name" :title="hint || product.name">{{ product.name }}</span>
      <template v-if="secondary === 'store-category' && isStockProduct(product)">
        <span v-if="product.categoryName?.trim()" class="bo-meta">{{ product.categoryName }}</span>
        <span v-else class="bo-meta bh-warning-text">暂未设置门店分类</span>
      </template>
      <span v-else-if="secondary === 'spec'" class="bo-meta">ID {{ product.displayId }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import BundleThumbnail from '../BundleThumbnail.vue';
import ProductTitle from '../ProductTitle.vue';
import { isStockProduct, missingPriceText, unavailableHint, type Product } from '../bundleModel';
const props = withDefaults(
  defineProps<{
    product: Product;
    member?: boolean;
    large?: boolean;
    accessoryPhotos?: boolean;
    twoLineTitle?: boolean;
    part?: 'thumbnail' | 'name';
    secondary?: 'spec' | 'spec-only' | 'store-category' | 'none';
    showStatusTags?: boolean;
  }>(),
  { secondary: 'spec' },
);
defineEmits<{ detail: [product: Product] }>();
const hint = computed(() => unavailableHint(props.product, props.member ? 'member' : 'catalog'));
</script>
