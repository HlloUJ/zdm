<template>
  <div class="catalog-results" aria-labelledby="catalog-results-heading">
    <header class="catalog-results__summary">
      <h3 id="catalog-results-heading">查询结果</h3>
      <span class="bo-meta">{{ products.length }} 款商品 · {{ count }} 个可售规格</span>
    </header>
    <template v-for="{ product, specs } in groups" :key="product.id">
      <section class="catalog-result" :data-product="product.id" :aria-label="product.name">
        <button
          type="button"
          class="catalog-result__product"
          :aria-label="product.name"
          :aria-pressed="selectedProductId === product.id"
          :aria-controls="selectedProductId === product.id && pairings.length ? 'catalog-pairing-results' : undefined"
          draggable="false"
          @dragstart.prevent
          @click="$emit('select', product.id)"
        >
          <ProductPicture class="catalog-result__picture" :picture="product.picture" :class="{ 'catalog-result__picture--service': product.kind === '服务' }" />
          <span class="catalog-result__copy">
            <span class="catalog-result__name">{{ product.name }}</span>
            <span class="bo-meta">{{ product.id }} · {{ product.category ?? product.kind }}</span>
          </span>
        </button>
        <SpecCards
          compact
          :specs="specs"
          :remaining="remaining"
          :order-spec-ids="orderSpecIds"
          @drag-start="(event, spec) => $emit('drag-start', event, spec)"
          @drag-end="$emit('drag-end')"
          @add="$emit('add', $event)"
        />
      </section>
      <section
        v-if="selectedProductId === product.id && pairings.length"
        id="catalog-pairing-results"
        class="catalog-pairings"
        aria-labelledby="catalog-pairing-heading"
      >
        <header class="catalog-pairings__head">
          <h4 id="catalog-pairing-heading">搭配商品</h4>
          <span class="bo-meta">{{ pairings.length }} 款商品</span>
        </header>
        <div v-for="pairing in pairings" :key="pairing.id" class="catalog-pairing-product" :data-product="pairing.id">
          <div class="catalog-pairing-product__identity">
            <ProductPicture class="bo-thumb" :picture="pairing.picture" :class="{ 'bo-thumb--service': pairing.kind === '服务' }" />
            <div class="catalog-result__copy">
              <strong>{{ pairing.name }}</strong>
              <span class="bo-meta">{{ pairing.id }} · {{ pairing.category ?? pairing.kind }}</span>
            </div>
          </div>
          <SpecCards
            compact
            :specs="inStockSpecs(pairing)"
            :remaining="remaining"
            :order-spec-ids="orderSpecIds"
            @drag-start="(event, spec) => $emit('drag-start', event, spec)"
            @drag-end="$emit('drag-end')"
            @add="$emit('add', $event)"
          />
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import ProductPicture from './ProductPicture.vue';
import SpecCards from './SpecCards.vue';
import type { Product, Spec } from './model';

const props = defineProps<{
  products: Product[];
  selectedProductId: string | null;
  pairings: Product[];
  remaining: (item: Spec) => number;
  orderSpecIds: ReadonlySet<string>;
}>();
defineEmits<{
  select: [id: string];
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  add: [spec: Spec];
}>();
const inStockSpecs = (product: Product) => product.specs.filter((spec) => spec.stock !== 0);
const groups = computed(() => props.products.map((product) => ({ product, specs: inStockSpecs(product) })));
const count = computed(() => groups.value.reduce((sum, { specs }) => sum + specs.length, 0));
</script>
