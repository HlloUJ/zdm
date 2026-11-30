<template>
  <DragSelection v-if="dragSelection" :products="orderedProducts" :members="modelValue" :selected="selectedIds"
    :editing="editing" :valid-quantities="validQuantities" :error-message="errorMessage"
    @add="add" @remove="remove" @quantity="quantity" @detail="detail" />
  <div v-else class="bo-workbench" :data-plan="plan">
    <div v-if="plan === '01' || plan === '02' || plan === '04'" class="bo-picking" :class="'bo-picking--' + plan">
      <section class="bo-source" aria-label="商品库">
        <header class="bo-source-head">
          <h3 class="bo-heading">商品库</h3>
          <t-input v-model="query" class="bo-search" clearable placeholder="搜索商品名称或 ID" />
        </header>
        <div v-if="plan === '01'" class="bo-counter">
          <nav class="bo-categories" aria-label="商品类型">
            <t-button v-for="type in categories" :key="type" :variant="category === type ? 'base' : 'text'"
              :aria-pressed="category === type" theme="default" @click="category = type">{{ type }}</t-button>
          </nav>
          <div class="bo-scroll"><OrderCatalog :products="visibleProducts" :selected="selectedIds" @add="add" @detail="detail" /></div>
        </div>
        <template v-else-if="plan === '02'">
          <t-radio-group v-model="category" class="bo-type-tabs" aria-label="商品类型">
            <t-radio-button v-for="type in categories" :key="type" :value="type">{{ type }}</t-radio-button>
          </t-radio-group>
          <div class="bo-scroll">
            <OrderCatalog :products="visibleProducts" :selected="selectedIds" mode="photos" @add="add" @detail="detail" />
          </div>
        </template>
        <div v-else class="bo-aisles">
          <section v-for="type in kinds" :key="type" class="bo-aisle">
            <h4>{{ type }} <small>{{ byType(type).length }} 款</small></h4>
            <div class="bo-scroll"><OrderCatalog :products="byType(type)" :selected="selectedIds" mode="compact" @add="add" @detail="detail" /></div>
          </section>
        </div>
      </section>
      <SelectedMembers :members="modelValue" :strip="plan !== '01'" @remove="remove" @quantity="quantity" @detail="detail" />
    </div>

    <section v-else class="bo-sheet" :aria-label="plan === '03' ? '快速选品' : '套装成员清单'">
      <header class="bo-source-head">
        <template v-if="plan === '03'">
          <t-radio-group v-model="onlySelected" aria-label="商品范围">
            <t-radio-button :value="false">全部商品</t-radio-button>
            <t-radio-button :value="true">已选商品（{{ modelValue.length }}）</t-radio-button>
          </t-radio-group>
          <div class="bo-sheet-filters">
            <t-select v-model="category" class="bo-type-select" aria-label="商品类型" :options="typeOptions" />
            <t-input v-model="query" clearable class="bo-search" placeholder="商品名称或 ID，唯一匹配时回车加入" @enter="addUniqueMatch" />
          </div>
        </template>
        <template v-else>
          <h3 class="bo-heading">套装成员清单 <small>{{ modelValue.length }} 款</small></h3>
          <t-select :value="''" class="bo-quick-select" filterable :options="options" placeholder="搜索商品名称或 ID，选择加入"
            @change="addById" />
        </template>
      </header>
      <div class="bo-scroll">
        <t-table row-key="id" :data="tableProducts" :columns="columns" table-layout="fixed"
          :empty="(plan === '05' || onlySelected) && !modelValue.length ? '尚未选择商品' : '暂无商品'">
          <template #pick="{ row }">
            <t-checkbox :checked="selectedIds.has(row.id)" :disabled="!selectedIds.has(row.id) && !!unavailableState(row)"
              :aria-label="'选择' + row.name" @change="checked => checked ? add(row) : remove(row)" />
          </template>
          <template #name="{ row }"><OrderProduct :product="row" secondary="spec-only" @detail="detail" /></template>
          <template #price="{ row }"><ProductUnitPrice :product="row" /></template>
          <template #quantity="{ row }">
            <MemberQuantity v-if="selectedIds.has(row.id)" :product="row" :model-value="amountById.get(row.id)!"
              @update:model-value="value => quantity(row, value)" />
            <span v-else class="bo-meta">—</span>
          </template>
          <template #actions="{ row }"><t-link theme="danger" :aria-label="'移除' + row.name" @click="remove(row)">移除</t-link></template>
        </t-table>
      </div>
    </section>
    <footer class="bo-total">
      <span>组合参考价</span>
      <BundlePrice v-if="modelValue.length && validQuantities" :members="modelValue" />
      <span v-else>—</span>
    </footer>
  </div>
  <Teleport v-if="dragSelection && detailProduct" defer to=".detail-product-summary .detail-price-row">
    <t-button type="button" :theme="buttonTheme('select-product')"
      :disabled="selectedIds.has(detailProduct.id) || !!unavailableState(detailProduct)" @click="add(detailProduct)">
      {{ selectedIds.has(detailProduct.id) ? '已添加到组合' : '添加到组合' }}
    </t-button>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue';
import { Checkbox as TCheckbox } from 'tdesign-vue-next';
import { buttonTheme } from '../../../src/components/foundation/actions/buttonFunctions';
import BundlePrice from '../BundlePrice.vue';
import ProductUnitPrice from '../ProductUnitPrice.vue';
import { kinds, unavailableState, type Kind, type Member, type Product } from '../fixtures';
import MemberQuantity from './MemberQuantity.vue';
import OrderCatalog from './OrderCatalog.vue';
import OrderProduct from './OrderProduct.vue';
import SelectedMembers from './SelectedMembers.vue';
import DragSelection from './DragSelection.vue';

const props = defineProps<{ plan: string; catalog: Product[]; modelValue: Member[]; editing: boolean; dragSelection?: boolean;
  errorMessage?: string; detailProduct?: Product }>();
const emit = defineEmits<{ 'update:modelValue': [members: Member[]]; detail: [product: Product] }>();
const detail = (product: Product) => emit('detail', product);
const categories = ['全部', ...kinds] as const;
const typeOptions = categories.map(value => ({ value, label: value === '全部' ? '全部类型' : value }));
const category = ref<(typeof categories)[number]>('全部');
const query = ref('');
const onlySelected = ref(false);
const amountById = computed(() => new Map(props.modelValue.map(m => [m.product.id, m.quantity])));
const selectedIds = computed(() => new Set(amountById.value.keys()));
const validQuantities = computed(() => props.modelValue.every(m => Number.isInteger(m.quantity) && m.quantity > 0));
const orderedProducts = computed(() => kinds.flatMap(type => props.catalog.filter(product => product.kind === type)));
const offered = computed(() => orderedProducts.value.filter(product => !unavailableState(product) || selectedIds.value.has(product.id)));
const matches = computed(() => {
  const term = query.value.trim();
  return offered.value.filter(p => p.name.includes(term) || p.id.includes(term));
});
const byType = (type: Kind) => matches.value.filter(p => p.kind === type);
const visibleProducts = computed(() => category.value === '全部' ? matches.value : byType(category.value));
const options = computed(() => offered.value.map(p => ({
  value: p.id, label: p.name + ' · ' + p.id, disabled: selectedIds.value.has(p.id) || !!unavailableState(p),
})));
const tableProducts = computed(() => {
  if (props.plan === '05') return props.modelValue.map(m => m.product);
  return onlySelected.value ? visibleProducts.value.filter(p => selectedIds.value.has(p.id)) : visibleProducts.value;
});
const columns = computed(() => [
  ...(props.plan === '03' ? [{ colKey: 'pick', title: '选择', width: 64 }] : []),
  { colKey: 'name', title: '商品', minWidth: 230 }, { colKey: 'id', title: '商品 ID', width: 110 },
  { colKey: 'kind', title: '商品类型', width: 112 }, { colKey: 'price', title: '参考单价', width: 155 },
  { colKey: 'quantity', title: '默认数量', width: 158 },
  ...(props.plan === '05' ? [{ colKey: 'actions', title: '操作', width: 72 }] : []),
]);
function add(product: Product) {
  if (selectedIds.value.has(product.id) || unavailableState(product)) return;
  emit('update:modelValue', [...props.modelValue, { product, quantity: 1 }]);
}
function remove(product: Product) {
  emit('update:modelValue', props.modelValue.filter(m => m.product.id !== product.id));
}
function quantity(product: Product, value: number) {
  if (product.kind !== '服务') emit('update:modelValue', props.modelValue.map(m => m.product.id === product.id ? { ...m, quantity: value } : m));
}
function addById(id: unknown) {
  const product = offered.value.find(p => p.id === id);
  if (product) add(product);
}
function addUniqueMatch() {
  if (query.value.trim() && !onlySelected.value && visibleProducts.value.length === 1) add(visibleProducts.value[0]);
}
</script>
