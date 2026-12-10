<template>
  <main class="cashier" :data-plan="plan" :aria-label="bundleLayout ? '收银台' : undefined">
    <header v-if="!bundleLayout" class="cashier__header">
      <h1>收银台</h1>
      <t-button theme="default" variant="text" @click="$emit('exit')">
        <template #icon><CloseIcon /></template>退出
      </t-button>
    </header>

    <div :class="bundleLayout ? 'ds-workspace cashier__bundle-workspace' : 'cashier__workbench'">
      <section
        :class="bundleLayout ? 'ds-pane ds-catalog-pane cashier__bundle-catalog' : 'catalog-panel'"
        aria-labelledby="catalog-heading"
      >
        <header :class="bundleLayout ? 'ds-pane-head' : 'pane-heading'">
          <component :is="bundleLayout ? 'h3' : 'h2'" id="catalog-heading">待选商品</component>
          <span v-if="!bundleLayout" class="minor number">{{ visibleProducts.length }} 款</span>
        </header>
        <CatalogQuery :query="query" :kind="kind" :bundle-layout="bundleLayout" @query="applyQuery" @kind="switchKind" />

        <div
          ref="catalogScroll"
          class="catalog-scroll"
          :class="{ 'ds-scroll ds-catalog-scroll': bundleLayout }"
          tabindex="0"
          aria-label="商品查询结果"
        >
          <div v-if="!visibleProducts.length" class="catalog-empty">
            <t-empty description="暂无符合条件的商品" />
          </div>
          <t-table
            v-else-if="plan === '05'"
            :data="visibleProducts"
            :columns="catalogColumns"
            :expanded-row-keys="activeId ? [activeId] : []"
            :expand-icon="false"
            row-key="id"
            size="small"
            class="catalog-table"
          >
            <template #product="{ row }">
              <div class="catalog-table__product" :data-product="row.id">
                <ProductPicture :picture="row.picture" />
                <div>
                  <div class="product-name" :title="row.name">{{ row.name }}</div>
                  <small class="minor">{{ row.id }} · {{ row.category ?? row.kind }}</small>
                </div>
              </div>
            </template>
            <template #specs="{ row }">
              <span v-if="row.specs.length === 1">{{ specName(row.specs[0]) }}</span>
              <span v-else>{{ row.specs.length }} 个规格</span>
            </template>
            <template #action="{ row }">
              <t-button
                size="small"
                :theme="activeId === row.id ? 'primary' : 'default'"
                variant="outline"
                :disabled="!canPick(row)"
                :aria-expanded="row.specs.length > 1 ? activeId === row.id : undefined"
                :aria-label="row.name + ' ' + actionLabel(row)"
                @click="selectProduct(row)"
              >{{ actionLabel(row) }}</t-button>
            </template>
            <template #expandedRow="{ row }">
              <BatchSpecPicker
                :key="row.id"
                v-model="batchQuantities"
                :product="row"
                :remaining="remaining"
                @add="append"
              />
            </template>
          </t-table>

          <div
            v-else
            ref="grid"
            :class="bundleLayout ? 'ds-cards cashier__bundle-cards' : 'catalog-grid'"
            :style="bundleLayout ? undefined : { '--catalog-columns': columns }"
          >
            <template v-for="(product, index) in visibleProducts" :key="product.id">
              <article
                class="catalog-product"
                :class="{ 'catalog-product--active': activeId === product.id, 'ds-card': bundleLayout }"
                :data-product="product.id"
                :draggable="plan === '04' && canPick(product)"
                @dragstart="startDrag($event, product)"
                @dragend="endDrag"
              >
                <ProductPicture
                  :picture="product.picture"
                  :class="{ 'catalog-product__service-picture': bundleLayout && product.kind === '服务' }"
                />
                <div v-if="bundleLayout && chosenProducts.has(product.id)" class="ds-card-tags">
                  <t-tag theme="primary" variant="light" size="small">已挑选</t-tag>
                </div>
                <div class="catalog-product__body">
                  <div class="product-name" :title="product.name">{{ product.name }}</div>
                  <span v-if="bundleLayout && product.category" class="minor catalog-product__meta">{{ product.category }}</span>
                  <span v-else-if="!bundleLayout" class="minor catalog-product__meta">{{ product.id }} · {{ product.category ?? product.kind }}</span>
                  <div class="catalog-product__actions">
                    <span v-if="product.specs.every((item) => item.stock === 0)" class="minor sold-out">已售完</span>
                    <span v-else class="minor catalog-product__spec-count">
                      {{ product.specs.length === 1 ? specName(product.specs[0]) : product.specs.length + ' 个规格' }}
                    </span>
                    <t-button
                      size="small"
                      :theme="activeId === product.id ? 'primary' : 'default'"
                      variant="outline"
                      :disabled="!canPick(product)"
                      :aria-expanded="product.specs.length > 1 ? activeId === product.id : undefined"
                      :aria-label="product.name + ' ' + actionLabel(product)"
                      @click="selectProduct(product)"
                    >{{ actionLabel(product) }}</t-button>
                  </div>
                </div>
              </article>

              <section
                v-if="plan === '01' && activeProduct && index === expansionIndex"
                class="inline-picker"
                aria-labelledby="inline-heading"
              >
                <header class="picker-heading">
                  <div class="picker-heading__identity">
                    <h3 id="inline-heading">选择规格</h3>
                    <span class="minor">{{ activeProduct.name }}</span>
                  </div>
                  <t-button theme="default" variant="text" shape="square" aria-label="收起规格" @click="closePicker">
                    <template #icon><CloseIcon /></template>
                  </t-button>
                </header>
                <SingleSpecPicker v-model="selected" mode="inline" :product="activeProduct" :remaining="remaining" />
                <SpecActions v-model="quantity" mode="inline" :spec="selectedSpec" :remaining="selectedRemaining" @add="addSelected" />
              </section>
            </template>
          </div>
        </div>
      </section>

      <section v-if="plan === '03'" class="spec-panel" aria-labelledby="spec-heading">
        <header class="pane-heading"><h2 id="spec-heading">选择规格</h2></header>
        <template v-if="activeProduct">
          <div class="spec-panel__body">
            <div class="spec-panel__product">
              <ProductPicture :picture="activeProduct.picture" />
              <div>
                <h3>{{ activeProduct.name }}</h3>
                <span class="minor">{{ activeProduct.id }} · {{ activeProduct.kind }}</span>
              </div>
            </div>
            <SingleSpecPicker v-model="selected" mode="column" :product="activeProduct" :remaining="remaining" />
          </div>
          <SpecActions v-model="quantity" mode="column" :spec="selectedSpec" :remaining="selectedRemaining" @add="addSelected" />
        </template>
        <div v-else class="spec-panel__empty"><t-empty description="从左侧选择商品" /></div>
      </section>

      <BundleOrderPanel v-if="bundleLayout" :lines="lines" :total="total" @quantity="setOrderQuantity" @remove="remove" />
      <OrderPanel v-else :lines="lines" :total="total" @quantity="setOrderQuantity" @remove="remove" @review="reviewOpen = true">
        <template v-if="plan === '04'" #staging>
          <div
            class="drop-target"
            :class="{ 'drop-target--over': over }"
            @dragover.prevent="over = Boolean(draggingId)"
            @dragleave="over = false"
            @drop.prevent="receiveDrop"
          >
            <DragMoveIcon aria-hidden="true" />
            <span>{{ over ? '松开后选择规格' : '拖入商品后选择规格' }}</span>
          </div>
          <section v-if="activeProduct" class="drop-picker" aria-labelledby="drop-heading">
            <header class="picker-heading">
              <div class="drop-picker__product">
                <ProductPicture :picture="activeProduct.picture" />
                <div><h3 id="drop-heading">{{ activeProduct.name }}</h3><span class="minor">待加入 · 未计入订单</span></div>
              </div>
              <t-button theme="default" variant="text" shape="square" aria-label="取消待选规格" @click="closePicker">
                <template #icon><CloseIcon /></template>
              </t-button>
            </header>
            <SingleSpecPicker v-model="selected" mode="drop" :product="activeProduct" :remaining="remaining" />
            <SpecActions v-model="quantity" mode="drop" :spec="selectedSpec" :remaining="selectedRemaining" @add="addSelected" />
          </section>
        </template>
      </OrderPanel>
    </div>

    <footer v-if="bundleLayout" class="t-dialog__footer t-dialog__footer--fullscreen">
      <t-button theme="default" @click="$emit('exit')">退出</t-button>
      <t-button :disabled="!lines.length" @click="reviewOpen = true">核对订单</t-button>
    </footer>

    <SpecDrawer
      v-if="plan === '02' && activeProduct"
      :key="activeProduct.id"
      v-model:selected="selected"
      v-model:quantity="quantity"
      :product="activeProduct"
      :remaining="remaining"
      @close="closePicker"
      @add="addSelected"
    />

    <t-dialog
      v-model:visible="reviewOpen"
      header="核对订单"
      role="dialog"
      aria-label="核对订单"
      aria-modal="true"
      width="min(680px, 92vw)"
      :cancel-btn="null"
      :confirm-btn="{ content: '返回收银台' }"
      @confirm="reviewOpen = false"
    >
      <PriceTable :lines="lines" />
      <div class="review-total"><span>订单总价</span><strong class="number">{{ money(total) }}</strong></div>
    </t-dialog>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { CloseIcon, DragMoveIcon } from 'tdesign-icons-vue-next';
import BatchSpecPicker from './BatchSpecPicker.vue';
import BundleOrderPanel from './BundleOrderPanel.vue';
import CatalogQuery from './CatalogQuery.vue';
import OrderPanel from './OrderPanel.vue';
import PriceTable from './PriceTable.vue';
import ProductPicture from './ProductPicture.vue';
import SingleSpecPicker from './SingleSpecPicker.vue';
import SpecActions from './SpecActions.vue';
import SpecDrawer from './SpecDrawer.vue';
import {
  categoryExists, defaultQuery, demoProduct, demoSpec, filterCatalog, initialOrder, maxQuantity, money,
  productsById, specName, specsById,
  type CatalogKind, type OrderLine, type PlanId, type Product, type Query, type Selection, type Spec,
} from './model';

const props = defineProps<{ plan: PlanId; example: boolean }>();
defineEmits<{ exit: [] }>();
const bundleLayout = computed(() => props.plan === '01');
const kind = ref<CatalogKind>('全部');
const query = ref(defaultQuery());
const order = ref<Selection[]>(props.example ? initialOrder.map((item) => ({ ...item })) : []);
const activeId = ref<string | null>(props.example ? demoProduct : null);
const selected = ref<string | null>(props.example ? demoSpec : null);
const quantity = ref(1);
const batchQuantities = ref<Record<string, number>>(props.example ? { [demoSpec]: 1, '812003-03': 1 } : {});
const reviewOpen = ref(false);
const draggingId = ref<string | null>(null);
const over = ref(false);
const grid = ref<HTMLElement | null>(null);
const catalogScroll = ref<HTMLElement | null>(null);
const columns = ref(props.plan === '03' ? 3 : 4);
const catalogColumns = [
  { colKey: 'product', title: '商品' },
  { colKey: 'specs', title: '可选规格', width: 124 },
  { colKey: 'action', title: '操作', width: 110, align: 'right' as const },
];

const visibleProducts = computed(() => filterCatalog(kind.value, query.value));
const activeProduct = computed(() => activeId.value ? productsById.get(activeId.value) : undefined);
const selectedSpec = computed(() => activeProduct.value?.specs.find((item) => item.id === selected.value));
const selectedRemaining = computed(() => selectedSpec.value ? remaining(selectedSpec.value) : 0);
const lines = computed<OrderLine[]>(() => order.value.map((line) => ({ ...line, ...specsById.get(line.specId)! })));
const total = computed(() => lines.value.reduce((sum, line) => sum + line.spec.cents * line.quantity, 0));
const chosenProducts = computed(() => new Set(lines.value.map(({ product }) => product.id)));
const expansionIndex = computed(() => {
  const index = visibleProducts.value.findIndex((product) => product.id === activeId.value);
  if (index < 0) return -1;
  const rowEnd = (Math.floor(index / columns.value) + 1) * columns.value - 1;
  return Math.min(rowEnd, visibleProducts.value.length - 1);
});

watch(selected, () => { quantity.value = 1; });
watch(grid, (element, _, onCleanup) => {
  if (!element) return;
  const observer = new ResizeObserver(([entry]) => {
    if (bundleLayout.value) {
      const gap = parseFloat(getComputedStyle(element).columnGap);
      // Match the 164px minimum from the bundle editor's auto-fill grid.
      columns.value = Math.max(1, Math.floor((entry.contentRect.width + gap) / (164 + gap)));
      return;
    }
    const limit = props.plan === '03' ? 3 : 4;
    columns.value = Math.max(1, Math.min(limit, Math.floor((entry.contentRect.width + 12) / 160)));
  });
  observer.observe(element);
  onCleanup(() => observer.disconnect());
});

function remaining(item: Spec) {
  return maxQuantity(item) - (order.value.find((line) => line.specId === item.id)?.quantity ?? 0);
}
function canPick(product: Product) {
  return product.specs.some((item) => remaining(item) > 0);
}
function actionLabel(product: Product) {
  if (!canPick(product)) return product.specs.every((item) => item.stock === 0) ? '不可选' : '已选';
  if (product.specs.length === 1) return '加入';
  if (activeId.value === product.id && (props.plan === '01' || props.plan === '05')) return '收起规格';
  return '选规格';
}
function closePicker() {
  activeId.value = null;
  selected.value = null;
  batchQuantities.value = {};
}
function selectProduct(product: Product, dropping = false) {
  if (!canPick(product)) return;
  if (product.specs.length === 1) {
    append([{ specId: product.specs[0].id, quantity: 1 }]);
    return;
  }
  if (activeId.value === product.id) {
    if (!dropping && (props.plan === '01' || props.plan === '05')) closePicker();
    return;
  }
  closePicker();
  activeId.value = product.id;
  if (props.plan === '01' || props.plan === '05') {
    void nextTick(() => {
      catalogScroll.value?.querySelector('.inline-picker, .batch-picker')?.scrollIntoView({ block: 'nearest' });
    });
  }
}
function append(selections: Selection[]) {
  for (const { specId, quantity: amount } of selections) {
    const offer = specsById.get(specId);
    if (!offer || !Number.isInteger(amount) || amount <= 0) continue;
    const addition = Math.min(remaining(offer.spec), amount);
    if (addition < 1) continue;
    const line = order.value.find((item) => item.specId === specId);
    if (line) line.quantity += addition;
    else order.value.push({ specId, quantity: addition });
  }
}
function addSelected() {
  if (!selectedSpec.value || selectedRemaining.value === 0) return;
  append([{ specId: selectedSpec.value.id, quantity: quantity.value }]);
  closePicker();
}
function setOrderQuantity(id: string, value: string | number) {
  const line = order.value.find((item) => item.specId === id);
  const item = specsById.get(id)?.spec;
  const amount = Number(value);
  if (line && item && Number.isInteger(amount) && amount > 0) line.quantity = Math.min(amount, maxQuantity(item));
}
function remove(id: string) {
  order.value = order.value.filter((item) => item.specId !== id);
}
function applyQuery(value: Query) {
  query.value = value;
  if (activeId.value && !visibleProducts.value.some((product) => product.id === activeId.value)) closePicker();
  if (catalogScroll.value) catalogScroll.value.scrollTop = 0;
}
function switchKind(value: CatalogKind) {
  kind.value = value;
  const category = categoryExists(value, query.value.category) ? query.value.category : '';
  applyQuery({ ...query.value, category });
}
function startDrag(event: DragEvent, product: Product) {
  if (props.plan !== '04' || !event.dataTransfer || !canPick(product)) return;
  draggingId.value = product.id;
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData('text/plain', product.id);
}
function endDrag() {
  draggingId.value = null;
  over.value = false;
}
function receiveDrop() {
  const product = draggingId.value ? productsById.get(draggingId.value) : undefined;
  if (product) selectProduct(product, true);
  endDrag();
}
</script>
