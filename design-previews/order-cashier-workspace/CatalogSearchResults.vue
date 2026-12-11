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
        <ProductPicture class="bo-thumb" :picture="product.picture" :class="{ 'bo-thumb--service': product.kind === '服务' }" />
        <div>
          <h4>{{ product.name }}</h4>
          <p class="bo-meta">ID {{ product.id }} · {{ product.category ?? product.kind }}</p>
        </div>
      </div>
      <t-table
        size="small"
        row-key="id"
        :data="specs"
        :columns="columns"
        :row-attributes="rowAttributes"
      >
        <template #spec="{ row }">
          <span class="catalog-result__spec">
            <DragMoveIcon v-if="remaining(row) > 0" class="ds-grip" aria-hidden="true" />
            <span>{{ specName(row) }}</span>
          </span>
        </template>
        <template #stock="{ row }">
          <span v-if="remaining(row) <= 0" class="bo-meta">{{ row.stock === null ? '已在订单中' : '已选满库存' }}</span>
          <span v-else class="number">{{ stockLabel(row) }}</span>
        </template>
        <template #price="{ row }"><span class="number catalog-result__price">{{ money(row.cents) }}</span></template>
      </t-table>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { DragMoveIcon } from 'tdesign-icons-vue-next';
import ProductPicture from './ProductPicture.vue';
import { money, specName, stockLabel, type Product, type Spec } from './model';

const props = withDefaults(defineProps<{
  products: Product[];
  remaining: (item: Spec) => number;
  title?: string;
}>(), { title: '查询结果' });
const emit = defineEmits<{
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  add: [spec: Spec];
}>();
const groups = computed(() => props.products.map((product) => ({
  product,
  specs: product.specs.filter((spec) => spec.stock !== 0),
})));
const count = computed(() => groups.value.reduce((sum, { specs }) => sum + specs.length, 0));
const columns = [
  { colKey: 'spec', title: '规格' },
  { colKey: 'stock', title: '库存', width: 122, align: 'right' as const },
  { colKey: 'price', title: '单价', width: 118, align: 'right' as const },
];
const rowAttributes = ({ row, type }: { row: Spec; type: string }) => {
  if (type !== 'body') return {};
  const available = props.remaining(row) > 0;
  return {
    class: 'spec-card',
    'data-catalog-spec': row.id,
    draggable: available,
    tabindex: available ? 0 : undefined,
    title: available ? '拖入已选商品区或按 Enter 加入' : undefined,
    onDragstart: (event: DragEvent) => emit('drag-start', event, row),
    onDragend: () => emit('drag-end'),
    onKeydown: (event: KeyboardEvent) => {
      if (!available || event.key !== 'Enter' || event.repeat) return;
      event.preventDefault();
      emit('add', row);
    },
  };
};
</script>
