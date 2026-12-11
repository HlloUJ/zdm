<template>
  <main class="cashier" data-plan="01" aria-label="收银台">
    <div class="cashier__body">
      <div class="ds-workspace cashier__bundle-workspace">
        <section
          class="ds-pane ds-catalog-pane"
          :class="{ 'ds-drop-active': overZone === 'catalog' }"
          aria-labelledby="catalog-heading"
          @dragover="allowDrop($event, 'catalog')"
          @dragleave="leaveDropZone($event, 'catalog')"
          @drop="dropSpec($event, 'catalog')"
        >
          <div class="catalog-controls">
            <header class="ds-pane-head"><h3 id="catalog-heading">待选商品</h3></header>
            <CatalogQuery
              ref="catalogQuery"
              :query="query"
              :view="view"
              :kind="kind"
              :category="category"
              :autofocus="!example"
              @search="applySearch"
              @browse="applyBrowse"
            />
          </div>

          <div class="ds-drop-surface">
            <div ref="catalogScroll" class="ds-scroll ds-catalog-scroll" tabindex="0" aria-labelledby="catalog-heading">
              <CatalogSearchResults
                v-if="activePairing || (view === 'search' && searchProducts.length)"
                :id="activePairing ? 'catalog-pairing-results' : undefined"
                :class="{ 'catalog-results--pairing': activePairing }"
                :title="activePairing ? '搭配商品' : undefined"
                :products="activePairing?.products ?? searchProducts"
                :remaining="remaining"
                @drag-start="(event, spec) => startDrag(event, spec, 'catalog')"
                @drag-end="clearDrag"
                @add="(spec) => addSpec(spec, 1)"
              >
                <template v-if="activePairing" #context>
                  <p class="bo-meta">已选 {{ activePairing.anchor.product.name }} · {{ specName(activePairing.anchor.spec) }}</p>
                </template>
                <template v-if="activePairing" #actions>
                  <t-button theme="default" variant="outline" size="small" aria-label="关闭搭配商品" @click="closePairing">
                    <template #icon><ArrowLeftIcon /></template>返回
                  </t-button>
                </template>
              </CatalogSearchResults>
              <template v-else-if="view === 'search'">
                <div v-if="!query.keyword" class="catalog-empty">
                  <div class="catalog-search-start">
                    <SearchIcon aria-hidden="true" />
                    <p>搜索后可直接拖入规格</p>
                  </div>
                </div>
                <div v-else class="catalog-empty">
                  <t-empty description="未找到可售商品" />
                </div>
              </template>
              <div v-else-if="!visibleProducts.length" class="catalog-empty">
                <t-empty description="暂无商品" />
              </div>
              <div v-else ref="grid" class="ds-cards">
                <template v-for="(product, index) in visibleProducts" :key="product.id">
                  <button
                    type="button"
                    class="ds-card cashier-product-card"
                    :class="{ 'cashier-product-card--active': activeId === product.id }"
                    :data-product="product.id"
                    :aria-label="product.name"
                    :aria-expanded="activeId === product.id"
                    :aria-controls="activeId === product.id ? 'inline-picker' : undefined"
                    draggable="false"
                    @dragstart.prevent
                    @click="selectProduct(product)"
                  >
                    <ProductPicture
                      :picture="product.picture"
                      :class="{ 'cashier-product-card__service': product.kind === '服务' }"
                    />
                    <span v-if="chosenProducts.has(product.id)" class="ds-card-tags">
                      <t-tag theme="primary" variant="light" size="small">已挑选</t-tag>
                    </span>
                    <span class="cashier-product-card__body">
                      <span class="cashier-product-card__name" :title="product.name">{{ product.name }}</span>
                      <span v-if="product.category" class="bo-meta">{{ product.category }}</span>
                      <span class="bo-meta cashier-product-card__specs">
                        {{ product.specs.length === 1 ? specName(product.specs[0]) : product.specs.length + ' 个规格' }}
                      </span>
                    </span>
                  </button>

                  <section
                    v-if="activeProduct && index === expansionIndex"
                    id="inline-picker"
                    class="inline-picker"
                    aria-labelledby="inline-heading"
                  >
                    <header class="picker-heading">
                      <div class="picker-heading__identity">
                        <h3 id="inline-heading">选择规格</h3>
                        <span class="bo-meta">{{ activeProduct.name }}</span>
                      </div>
                      <t-button theme="default" variant="text" shape="square" aria-label="收起规格" @click="closePicker">
                        <template #icon><CloseIcon /></template>
                      </t-button>
                    </header>
                    <SingleSpecPicker
                      v-model="selected"
                      :product="activeProduct"
                      :remaining="remaining"
                      @drag-start="(event, spec) => startDrag(event, spec, 'catalog')"
                      @drag-end="clearDrag"
                    />
                    <SpecActions v-model="quantity" :spec="selectedSpec" :remaining="selectedRemaining" @add="addSelected" />
                  </section>
                </template>
              </div>
            </div>
          </div>
        </section>

        <BundleOrderPanel
          :lines="lines"
          :total="total"
          :drop-active="overZone === 'selected'"
          :incoming="dragging?.from === 'catalog'"
          :pairable-specs="pairableSpecs"
          :pairing-source="pairingSource"
          @pairing="togglePairing"
          @quantity="setOrderQuantity"
          @remove="remove"
          @exit="emit('exit')"
          @review="reviewOpen = true"
          @drag-start="(event, spec) => startDrag(event, spec, 'selected')"
          @drag-end="clearDrag"
          @drag-over="allowDrop($event, 'selected')"
          @drag-leave="leaveDropZone($event, 'selected')"
          @drop-spec="dropSpec($event, 'selected')"
        />
      </div>
    </div>

    <t-dialog
      v-model:visible="reviewOpen"
      header="核对订单"
      role="dialog"
      aria-label="核对订单"
      aria-modal="true"
      width="min(680px, 92vw)"
      :cancel-btn="null"
      :close-on-esc-keydown="true"
      :confirm-btn="{ content: '返回收银台' }"
      @confirm="reviewOpen = false"
    >
      <PriceTable :lines="lines" />
      <div class="review-total"><span>订单总价</span><strong class="number">{{ money(total) }}</strong></div>
    </t-dialog>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { ArrowLeftIcon, CloseIcon, SearchIcon } from 'tdesign-icons-vue-next';
import BundleOrderPanel from './BundleOrderPanel.vue';
import CatalogQuery from './CatalogQuery.vue';
import CatalogSearchResults from './CatalogSearchResults.vue';
import PriceTable from './PriceTable.vue';
import ProductPicture from './ProductPicture.vue';
import SingleSpecPicker from './SingleSpecPicker.vue';
import SpecActions from './SpecActions.vue';
import {
  defaultQuery, demoKeyword, filterCatalog, initialOrder, maxQuantity, money,
  pairingProductsFor, productsById, specName, specsById,
  type CatalogKind, type CatalogView, type OrderLine, type Product, type Query, type Selection, type Spec,
} from './model';

type DropZone = 'catalog' | 'selected';

const props = defineProps<{ example: boolean }>();
const emit = defineEmits<{ exit: [] }>();

const view = ref<CatalogView>('search');
const kind = ref<CatalogKind>('全部');
const category = ref('');
const query = ref({ ...defaultQuery(), keyword: props.example ? demoKeyword : '' });
const order = ref<Selection[]>(props.example ? initialOrder.map((item) => ({ ...item })) : []);
const activeId = ref<string | null>(null);
const selected = ref<string | null>(null);
const quantity = ref(1);
const reviewOpen = ref(false);
const pairingSource = ref<string | null>(null);
const dragging = ref<{ from: DropZone; spec: Spec; amount: number } | null>(null);
const overZone = ref<DropZone | null>(null);
const grid = ref<HTMLElement | null>(null);
const catalogScroll = ref<HTMLElement | null>(null);
const catalogQuery = ref<InstanceType<typeof CatalogQuery> | null>(null);
const columns = ref(1);

const visibleProducts = computed(() => filterCatalog(kind.value, { keyword: '', category: category.value }));
const searchProducts = computed(() => query.value.keyword ? filterCatalog('全部', query.value) : []);
const activeProduct = computed(() => activeId.value ? productsById.get(activeId.value) : undefined);
const selectedSpec = computed(() => activeProduct.value?.specs.find((item) => item.id === selected.value));
const selectedRemaining = computed(() => selectedSpec.value ? remaining(selectedSpec.value) : 0);
const lines = computed<OrderLine[]>(() => order.value.map((line) => ({ ...line, ...specsById.get(line.specId)! })));
const total = computed(() => lines.value.reduce((sum, line) => sum + line.spec.cents * line.quantity, 0));
const chosenProducts = computed(() => new Set(lines.value.map(({ product }) => product.id)));
const pairingsByProduct = computed(() => {
  const pairings = new Map<string, Product[]>();
  for (const id of chosenProducts.value) {
    const products = pairingProductsFor(id).filter((product) => !chosenProducts.value.has(product.id));
    if (products.length) pairings.set(id, products);
  }
  return pairings;
});
const pairableSpecs = computed(() => new Set(
  lines.value.filter((line) => pairingsByProduct.value.has(line.product.id)).map((line) => line.specId),
));
const activePairing = computed(() => {
  const anchor = lines.value.find((line) => line.specId === pairingSource.value);
  if (!anchor) return null;
  const products = pairingsByProduct.value.get(anchor.product.id);
  return products ? { anchor, products } : null;
});
const expansionIndex = computed(() => {
  const index = visibleProducts.value.findIndex((product) => product.id === activeId.value);
  if (index < 0) return -1;
  const rowEnd = (Math.floor(index / columns.value) + 1) * columns.value - 1;
  return Math.min(rowEnd, visibleProducts.value.length - 1);
});

watch(selected, () => { quantity.value = 1; });
watch(activePairing, (pairing) => {
  if (!pairing && pairingSource.value) closePairing();
});
watch(grid, (element, _, onCleanup) => {
  if (!element) return;
  const syncColumns = () => { columns.value = getComputedStyle(element).gridTemplateColumns.trim().split(/\s+/).length; };
  const observer = new ResizeObserver(syncColumns);
  observer.observe(element);
  syncColumns();
  onCleanup(() => observer.disconnect());
});

onMounted(() => window.addEventListener('keydown', exitOnEscape, true));
onBeforeUnmount(() => window.removeEventListener('keydown', exitOnEscape, true));

function exitOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || event.repeat || reviewOpen.value || dragging.value) return;
  if (catalogQuery.value?.closePopups()) return;
  event.preventDefault();
  emit('exit');
}

function remaining(item: Spec) {
  return maxQuantity(item) - (order.value.find((line) => line.specId === item.id)?.quantity ?? 0);
}
function closePicker() {
  activeId.value = null;
  selected.value = null;
}
function selectProduct(product: Product) {
  if (activeId.value === product.id) {
    closePicker();
    return;
  }
  activeId.value = product.id;
  selected.value = product.specs.length === 1 ? product.specs[0].id : null;
  quantity.value = 1;
  void nextTick(() => {
    catalogScroll.value?.querySelector('#inline-picker')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}
function addSpec(spec: Spec, amount: number) {
  const addition = Math.min(remaining(spec), amount);
  if (addition <= 0) return false;
  const line = order.value.find((item) => item.specId === spec.id);
  if (line) line.quantity += addition;
  else order.value.push({ specId: spec.id, quantity: addition });
  return true;
}
function addSelected() {
  if (selectedSpec.value && addSpec(selectedSpec.value, quantity.value)) closePicker();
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
function scrollCatalogToTop() {
  if (catalogScroll.value) catalogScroll.value.scrollTop = 0;
}
function closePairing() {
  pairingSource.value = null;
  scrollCatalogToTop();
}
function togglePairing(specId: string) {
  if (pairingSource.value === specId) {
    closePairing();
    return;
  }
  pairingSource.value = specId;
  scrollCatalogToTop();
}
function resetCatalogPosition() {
  closePicker();
  closePairing();
}
function applySearch(value: Query) {
  view.value = 'search';
  query.value = value;
  resetCatalogPosition();
}
function applyBrowse(type: CatalogKind, selectedCategory: string) {
  view.value = 'browse';
  kind.value = type;
  category.value = selectedCategory;
  resetCatalogPosition();
}
function startDrag(event: DragEvent, spec: Spec, from: DropZone) {
  const transfer = event.dataTransfer;
  const product = specsById.get(spec.id)?.product;
  if (!transfer || !product || (from === 'catalog' && remaining(spec) <= 0)) {
    event.preventDefault();
    return;
  }

  const amount = from === 'catalog' && selected.value === spec.id ? quantity.value : 1;
  dragging.value = { from, spec, amount };
  transfer.effectAllowed = from === 'catalog' ? 'copy' : 'move';
  transfer.setData('text/plain', spec.id);
  const source = event.currentTarget as HTMLElement;
  const thumbnail = source.closest('[data-order-spec]')?.querySelector('.bo-thumb')
    ?? catalogScroll.value?.querySelector('[data-product="' + product.id + '"] .product-picture');
  const preview = document.createElement('div');
  preview.className = 'ds-drag-preview';
  preview.setAttribute('aria-hidden', 'true');
  if (thumbnail) {
    const photo = thumbnail.cloneNode(true) as HTMLElement;
    photo.classList.add('bo-thumb');
    preview.append(photo);
  }
  const label = document.createElement('span');
  label.className = 'ds-drag-name';
  label.textContent = product.name + ' · ' + specName(spec);
  preview.append(label);
  document.body.append(preview);
  transfer.setDragImage(preview, 10, 14);
  requestAnimationFrame(() => preview.remove());
}
function allowDrop(event: DragEvent, target: DropZone) {
  if (!dragging.value || dragging.value.from === target || !event.dataTransfer) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = target === 'selected' ? 'copy' : 'move';
  overZone.value = target;
}
function leaveDropZone(event: DragEvent, zone: DropZone) {
  const target = event.relatedTarget;
  const inside = event.currentTarget instanceof Element && target instanceof Node && event.currentTarget.contains(target);
  if (overZone.value === zone && !inside) overZone.value = null;
}
function clearDrag() {
  dragging.value = null;
  overZone.value = null;
}
function dropSpec(event: DragEvent, target: DropZone) {
  const source = dragging.value;
  if (!source || source.from === target) return;
  event.preventDefault();
  if (target === 'selected') addSpec(source.spec, source.amount);
  else remove(source.spec.id);
  clearDrag();
}
</script>
