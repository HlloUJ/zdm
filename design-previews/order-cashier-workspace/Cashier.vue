<template>
  <main class="cashier" data-plan="01" aria-label="收银台">
    <header class="cashier-header">
      <div class="cashier-header__brand">
        <span class="cashier-header__logo"><WalletIcon aria-hidden="true" /></span>
        <h1>收银台</h1>
      </div>
      <div class="cashier-header__actions">
        <slot name="preview-tools" />
        <t-button theme="default" variant="text" size="large" @click="emit('exit')">退出（或按ESC键）</t-button>
      </div>
    </header>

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
                @drag-start="startCatalogDrag"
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
          :lines="order"
          :total="total"
          :order-note="orderNote"
          :drop-active="overZone === 'selected'"
          :incoming="dragging?.from === 'catalog'"
          @quantity="setOrderQuantity"
          @customize="setCustomization"
          @remove="remove"
          @review="reviewOpen = true"
          @manual-add="openManualDialog"
          @note="openOrderNote"
          @remove-note="orderNote = ''"
          @drag-start="startOrderDrag"
          @drag-end="clearDrag"
          @drag-over="allowDrop($event, 'selected')"
          @drag-leave="leaveDropZone($event, 'selected')"
          @drop-spec="dropSpec($event, 'selected')"
        />
      </div>
    </div>

    <ManualEntryDialog v-model:visible="manualOpen" :selected-lines="order" @add="addManualEntry" />

    <AdminFormDialog
      v-model:visible="noteOpen"
      header="订单备注"
      role="dialog"
      aria-label="订单备注"
      aria-modal="true"
      :data="noteDraft"
      :label-width="0"
      :confirmation="formConfirmation('edit')"
      confirm-function="save"
      @confirm="saveOrderNote"
    >
      <t-form-item name="text">
        <t-textarea v-model="noteDraft.text" placeholder="请输入备注" :maxlength="200" :autosize="{ minRows: 4 }" />
      </t-form-item>
    </AdminFormDialog>

    <t-dialog
      v-model:visible="reviewOpen"
      header="核对订单"
      role="dialog"
      aria-label="核对订单"
      aria-modal="true"
      width="min(480px, 92vw)"
      placement="center"
      dialog-class-name="cashier-receipt-dialog"
      :cancel-btn="null"
      :close-on-esc-keydown="true"
      :confirm-btn="{ content: '确认' }"
      @confirm="confirmOrder"
    >
      <OrderReceipt :lines="order" :total="total" :note="orderNote" />
    </t-dialog>
  </main>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { SearchIcon, WalletIcon } from 'tdesign-icons-vue-next';
import { AdminFormDialog, adminFeedback } from '@/components/foundation';
import { formConfirmation } from '@/components/foundation/actions/confirmation';
import defaultProductImage from '@/pages/store-services/default-image.png';
import BundleOrderPanel from './BundleOrderPanel.vue';
import CatalogQuery from './CatalogQuery.vue';
import CatalogSearchResults from './CatalogSearchResults.vue';
import ManualEntryDialog from './ManualEntryDialog.vue';
import OrderReceipt from './OrderReceipt.vue';
import {
  catalogOrderLine, defaultQuery, demoKeyword, filterCatalog, initialOrder, maxQuantity,
  pairingProductsFor, specName, specsById,
  type ManualEntry, type OrderLine, type Query, type Spec,
} from './model';

type DropZone = 'catalog' | 'selected';
type DragSource = { from: 'catalog'; spec: Spec } | { from: 'selected'; lineId: string };

const props = defineProps<{ example: boolean }>();
const emit = defineEmits<{ exit: []; 'order-created': [] }>();

const query = ref({ ...defaultQuery(), keyword: props.example ? demoKeyword : '' });
const order = ref<OrderLine[]>(props.example ? initialOrder.map((item) => ({ ...item })) : []);
const manualOpen = ref(false);
const noteOpen = ref(false);
const orderNote = ref('');
const noteDraft = reactive({ text: '' });
const reviewOpen = ref(false);
const selectedSearchProductId = ref<string | null>(null);
const dragging = ref<DragSource | null>(null);
const overZone = ref<DropZone | null>(null);
const catalogScroll = ref<HTMLElement | null>(null);
const catalogQuery = ref<InstanceType<typeof CatalogQuery> | null>(null);
let nextManualId = 1;

const searchProducts = computed(() => query.value.keyword ? filterCatalog(query.value) : []);
const orderSpecIds = computed(() => new Set(order.value.flatMap(({ specId }) => specId ? [specId] : [])));
const total = computed(() => order.value.reduce((sum, line) => sum + line.cents * line.quantity, 0));
const searchPairings = computed(() => {
  const id = selectedSearchProductId.value;
  return id ? pairingProductsFor(id) : [];
});

onMounted(() => window.addEventListener('keydown', exitOnEscape, true));
onBeforeUnmount(() => window.removeEventListener('keydown', exitOnEscape, true));

function exitOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || event.repeat) return;
  if (manualOpen.value || noteOpen.value || reviewOpen.value || dragging.value) return;
  if (catalogQuery.value?.closeSuggestions()) return;
  event.preventDefault();
  emit('exit');
}

function canAddSpec(spec: Spec) {
  return maxQuantity(spec) > 0 && !orderSpecIds.value.has(spec.id);
}
function addSpec(spec: Spec) {
  if (!canAddSpec(spec)) return;
  const line = catalogOrderLine(spec.id);
  if (line) order.value.push(line);
}
function openManualDialog() {
  catalogQuery.value?.closeSuggestions();
  manualOpen.value = true;
}
function openOrderNote() {
  catalogQuery.value?.closeSuggestions();
  noteDraft.text = orderNote.value;
  noteOpen.value = true;
}
function saveOrderNote() {
  orderNote.value = noteDraft.text;
  noteOpen.value = false;
  adminFeedback.actionSuccess({ action: '保存', target: '订单备注' });
}
function confirmOrder() {
  if (!reviewOpen.value || !order.value.length) return;
  reviewOpen.value = false;
  adminFeedback.success('订单创建成功');
  emit('order-created');
}
function addManualEntry({ pictureUrl, ...entry }: ManualEntry) {
  order.value.push({
    ...entry,
    id: 'manual-' + nextManualId++,
    quantity: 1,
    picture: { url: pictureUrl || defaultProductImage },
  });
}
function setOrderQuantity(id: string, value: string | number) {
  const line = order.value.find((item) => item.id === id);
  const amount = Number(value);
  if (line && !line.fixedQuantity && Number.isSafeInteger(amount) && amount > 0) {
    line.quantity = Math.min(amount, line.quantityLimit ?? amount);
  }
}
function setCustomization(id: string, customized: boolean) {
  const line = order.value.find((item) => item.id === id);
  if (line) line.customized = customized;
}
function remove(id: string) {
  order.value = order.value.filter((item) => item.id !== id);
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
function startCatalogDrag(event: DragEvent, spec: Spec) {
  const product = specsById.get(spec.id)?.product;
  if (!product || !canAddSpec(spec)) {
    event.preventDefault();
    return;
  }
  const element = event.currentTarget as HTMLElement;
  const thumbnail = element.closest('[data-product]')?.querySelector('.product-picture');
  startDrag(event, { from: 'catalog', spec }, product.name + ' · ' + specName(spec), thumbnail);
}
function startOrderDrag(event: DragEvent, line: OrderLine) {
  const element = event.currentTarget as HTMLElement;
  const name = line.specification ? line.name + ' · ' + line.specification : line.name;
  startDrag(event, { from: 'selected', lineId: line.id }, name, element.querySelector('.bo-thumb'));
}
function startDrag(event: DragEvent, source: DragSource, name: string, thumbnail?: Element | null) {
  const transfer = event.dataTransfer;
  if (!transfer) {
    event.preventDefault();
    return;
  }

  dragging.value = source;
  transfer.effectAllowed = source.from === 'catalog' ? 'copy' : 'move';
  transfer.setData('text/plain', source.from === 'catalog' ? source.spec.id : source.lineId);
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
  label.textContent = name;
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
  if (source.from === 'catalog') addSpec(source.spec);
  else remove(source.lineId);
  clearDrag();
}
</script>
