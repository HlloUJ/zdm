<template>
  <div class="catalog-results" :aria-label="title">
    <header class="catalog-results__summary">
      <div>
        <h3>{{ title }}</h3>
        <slot name="context" />
      </div>
      <div class="catalog-results__summary-actions">
        <span class="bo-meta">{{ products.length }} 款商品 · {{ count }} 个可售规格</span>
        <slot name="actions" />
      </div>
    </header>
    <section
      v-for="{ product, specs } in groups"
      :key="product.id"
      class="catalog-result"
      :data-product="product.id"
      :aria-label="product.name"
    >
      <div class="catalog-result__product">
        <ProductPicture class="catalog-result__picture" :picture="product.picture" :class="{ 'catalog-result__picture--service': product.kind === '服务' }" />
        <div>
          <h4>{{ product.name }}</h4>
          <p class="bo-meta">ID {{ product.id }} · {{ product.category ?? product.kind }}</p>
        </div>
      </div>
      <SpecCards
        :specs="specs"
        :remaining="remaining"
        @drag-start="(event, spec) => $emit('drag-start', event, spec)"
        @drag-end="$emit('drag-end')"
        @add="$emit('add', $event)"
      />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import ProductPicture from './ProductPicture.vue';
import SpecCards from './SpecCards.vue';
import type { Product, Spec } from './model';

const props = withDefaults(defineProps<{
  products: Product[];
  remaining: (item: Spec) => number;
  title?: string;
}>(), { title: '查询结果' });
defineEmits<{
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  add: [spec: Spec];
}>();
const groups = computed(() => props.products.map((product) => ({
  product,
  specs: product.specs.filter((spec) => spec.stock !== 0),
})));
const count = computed(() => groups.value.reduce((sum, { specs }) => sum + specs.length, 0));
</script>
