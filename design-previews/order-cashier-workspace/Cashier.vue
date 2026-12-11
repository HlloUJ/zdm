<template>
  <main class="cashier" data-plan="01" aria-label="收银台">
    <div class="cashier__body">
      <div class="ds-workspace cashier__bundle-workspace">
        <section
          class="ds-pane ds-catalog-pane"
          :class="{ 'ds-drop-active': overZone === 'catalog' }"
          aria-label="待选商品"
          @dragover="allowDrop($event, 'catalog')"
          @dragleave="leaveDropZone($event, 'catalog')"
          @drop="dropSpec($event, 'catalog')"
        >
          <div class="catalog-controls">
            <CatalogQuery
              ref="catalogQuery"
              :query="query"
              :autofocus="!example"
              @search="applySearch"
            />
          </div>

          <div class="ds-drop-surface">
            <div ref="catalogScroll" class="ds-scroll ds-catalog-scroll" tabindex="0" aria-label="待选商品列表">
              <CatalogSearchResults
                v-if="searchProducts.length"
                :products="searchProducts"
                :selected-product-id="selectedSearchProductId"
                :pairings="searchPairings"
                :can-add-spec="canAddSpec"
                :order-spec-ids="orderSpecIds"
                @select="selectSearchProduct"
                @drag-start="(event, spec) => startDrag(event, spec, 'catalog')"
                @drag-end="clearDrag"
                @add="addSpec"
              />
              <div v-else-if="query.keyword" class="catalog-empty">
                <t-empty description="未找到可售商品" />
              </div>
              <div v-else class="catalog-empty">
                <div class="catalog-search-start">
                  <SearchIcon aria-hidden="true" />
                  <p>搜索后可直接将商品规格拖入已选商品</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <BundleOrderPanel
          :lines="lines"
          :total="total"
          :drop-active="overZone === 'selected'"
          :incoming="dragging?.from === 'catalog'"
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
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import BundleOrderPanel from './BundleOrderPanel.vue';
import CatalogQuery from './CatalogQuery.vue';
import CatalogSearchResults from './CatalogSearchResults.vue';
import PriceTable from './PriceTable.vue';
import {
  defaultQuery, demoKeyword, filterCatalog, initialOrder, maxQuantity, money,
  pairingProductsFor, specName, specsById,
  type OrderLine, type Query, type Selection, type Spec,
} from './model';

type DropZone = 'catalog' | 'selected';

const props = defineProps<{ example: boolean }>();
const emit = defineEmits<{ exit: [] }>();

const query = ref({ ...defaultQuery(), keyword: props.example ? demoKeyword : '' });
const order = ref<Selection[]>(props.example ? initialOrder.map((item) => ({ ...item })) : []);
const reviewOpen = ref(false);
const selectedSearchProductId = ref<string | null>(null);
const dragging = ref<{ from: DropZone; spec: Spec } | null>(null);
const overZone = ref<DropZone | null>(null);
const catalogScroll = ref<HTMLElement | null>(null);
const catalogQuery = ref<InstanceType<typeof CatalogQuery> | null>(null);

const searchProducts = computed(() => query.value.keyword ? filterCatalog(query.value) : []);
const lines = computed<OrderLine[]>(() => order.value.map((line) => ({ ...line, ...specsById.get(line.specId)! })));
const orderSpecIds = computed(() => new Set(order.value.map((line) => line.specId)));
const total = computed(() => lines.value.reduce((sum, line) => sum + line.spec.cents * line.quantity, 0));
const searchPairings = computed(() => {
  const id = selectedSearchProductId.value;
  return id ? pairingProductsFor(id) : [];
});

onMounted(() => window.addEventListener('keydown', exitOnEscape, true));
onBeforeUnmount(() => window.removeEventListener('keydown', exitOnEscape, true));

function exitOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || event.repeat || reviewOpen.value || dragging.value) return;
  if (catalogQuery.value?.closeSuggestions()) return;
  event.preventDefault();
  emit('exit');
}

function canAddSpec(spec: Spec) {
  return maxQuantity(spec) > 0 && !orderSpecIds.value.has(spec.id);
}
function addSpec(spec: Spec) {
  if (canAddSpec(spec)) order.value.push({ specId: spec.id, quantity: 1 });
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
function selectSearchProduct(id: string) {
  selectedSearchProductId.value = id;
  void nextTick(() => {
    catalogScroll.value?.querySelector('#catalog-pairing-heading')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  });
}
function applySearch(value: Query) {
  query.value = value;
  const exactId = value.productId ?? value.keyword;
  selectedSearchProductId.value = searchProducts.value.find((product) => product.id === exactId)?.id ?? null;
  scrollCatalogToTop();
}
function startDrag(event: DragEvent, spec: Spec, from: DropZone) {
  const transfer = event.dataTransfer;
  const product = specsById.get(spec.id)?.product;
  if (!transfer || !product || (from === 'catalog' && !canAddSpec(spec))) {
    event.preventDefault();
    return;
  }

  dragging.value = { from, spec };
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
  if (target === 'selected') addSpec(source.spec);
  else remove(source.spec.id);
  clearDrag();
}
</script>
