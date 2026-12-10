<template>
  <t-drawer
    :visible="true"
    header="选择规格"
    role="dialog"
    aria-label="选择规格"
    aria-modal="true"
    size="min(430px, 100%)"
    placement="right"
    :footer="true"
    :close-btn="true"
    @close="$emit('close')"
  >
    <t-card :bordered="false" class="drawer-product">
      <template #cover><ProductPicture :picture="product.picture" /></template>
      <div class="drawer-product__name">{{ product.name }}</div>
      <div class="minor">{{ product.kind }} · {{ product.id }}</div>
    </t-card>
    <t-card :bordered="false">
      <div v-for="(dimension, index) in product.dimensions" :key="dimension" class="drawer-attribute">
        <h3>{{ dimension }}</h3>
        <div class="drawer-attribute__options">
          <t-check-tag
            v-for="value in options[index]"
            :key="value"
            size="large"
            :checked="values[index] === value"
            :disabled="!canChoose(index, value)"
            @change="choose(index, value)"
          >{{ value }}</t-check-tag>
        </div>
      </div>
      <t-descriptions v-if="spec" :column="1" class="drawer-match">
        <t-descriptions-item label="当前规格">{{ specName(spec) }}</t-descriptions-item>
        <t-descriptions-item label="库存">{{ stockLabel(spec) }}</t-descriptions-item>
      </t-descriptions>
      <p v-else class="minor">选择完整规格后显示库存和单价</p>
    </t-card>
    <template #footer>
      <SpecActions
        v-model="quantity"
        mode="drawer"
        :spec="spec"
        :remaining="spec ? remaining(spec) : 0"
        @add="$emit('add')"
        @cancel="$emit('close')"
      />
    </template>
  </t-drawer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import ProductPicture from './ProductPicture.vue';
import SpecActions from './SpecActions.vue';
import { specName, stockLabel, type Product, type Spec } from './model';

const props = defineProps<{ product: Product; remaining: (item: Spec) => number }>();
const selected = defineModel<string | null>('selected', { required: true });
const quantity = defineModel<number>('quantity', { required: true });
defineEmits<{ add: []; close: [] }>();

const spec = computed(() => props.product.specs.find((item) => item.id === selected.value));
const values = ref([...spec.value?.values ?? []]);
const options = computed(() => props.product.dimensions.map((_, index) => [...new Set(props.product.specs.map((item) => item.values[index]))]));

function matchesPrefix(item: Spec, prefix: string[]) {
  return prefix.every((value, index) => item.values[index] === value);
}
function canChoose(index: number, value: string) {
  if (values.value.length < index) return false;
  const prefix = [...values.value.slice(0, index), value];
  return props.product.specs.some((item) => matchesPrefix(item, prefix) && props.remaining(item) > 0);
}
function choose(index: number, value: string) {
  const prefix = [...values.value.slice(0, index), value];
  const full = [...prefix, ...values.value.slice(index + 1)];
  const matched = props.product.specs.find(
    (item) => full.length === props.product.dimensions.length && matchesPrefix(item, full) && props.remaining(item) > 0,
  );
  values.value = matched ? full : prefix;
  selected.value = matched?.id ?? null;
}
</script>
