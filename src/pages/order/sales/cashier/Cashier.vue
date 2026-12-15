<template>
  <t-dialog
    visible
    mode="full-screen"
    :attach="attach"
    :header="false"
    :footer="false"
    :close-btn="false"
    :close-on-esc-keydown="false"
    :close-on-overlay-click="false"
    aria-label="收银台"
    dialog-class-name="sales-cashier-dialog"
  >
    <main class="cashier" data-plan="01" aria-label="收银台">
      <header class="cashier-header">
        <h1 class="cashier-header__brand"><CashierBrand /></h1>
        <div class="cashier-header__actions">
          <t-button theme="default" variant="text" size="large" :disabled="saving" @click="emit('exit')">退出（或按ESC键）</t-button>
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
                :context="context"
                autofocus
                @search="applySearch"
              />
            </div>

            <div class="ds-drop-surface">
              <div ref="catalogScroll" class="ds-scroll ds-catalog-scroll" tabindex="0" aria-label="待选商品列表">
                <div v-if="readingCatalog" class="catalog-empty">
                  <t-loading text="正在搜索商品" />
                </div>
                <div v-else-if="catalogError" class="catalog-empty">
                  <t-alert theme="error" :message="catalogError">
                    <template #operation><t-link theme="primary" @click="applySearch(query)">重试</t-link></template>
                  </t-alert>
                </div>
                <CatalogSearchResults
                  v-else-if="searchProducts.length"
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
          >
            <template #owner>
              <OwnerField ref="ownerField" v-model="owner" :context="context" />
            </template>
          </BundleOrderPanel>
        </div>
      </div>

      <ManualEntryDialog
        v-model:visible="manualOpen"
        :selected-lines="order"
        :context="context"
        @add="addManualEntry"
      />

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
        :close-on-esc-keydown="!saving"
        :close-on-overlay-click="false"
        :close-btn="!saving"
        :confirm-btn="{ content: '确认', loading: saving }"
        @confirm="confirmOrder"
      >
        <OrderReceipt :lines="order" :total="total" :note="orderNote">
          <template #beforeNote>
            <div class="owner-readout cashier-footer-note__text">订单负责人：{{ owner.name }}</div>
          </template>
        </OrderReceipt>
      </t-dialog>
    </main>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { AdminFormDialog, adminFeedback } from '@/components/foundation';
import { formConfirmation } from '@/components/foundation/actions/confirmation';
import defaultProductImage from '@/pages/store-services/default-image.png';
import CashierBrand from '../CashierBrand.vue';
import BundleOrderPanel from './BundleOrderPanel.vue';
import CatalogQuery from './CatalogQuery.vue';
import CatalogSearchResults from './CatalogSearchResults.vue';
import ManualEntryDialog from './ManualEntryDialog.vue';
import OrderReceipt from './OrderReceipt.vue';
import OwnerField from './OwnerField.vue';
import { getLoginUser } from '@/services/auth';
import { createSalesOrder, discardCashierImage, searchCashierCatalog } from './api';
import {
  catalogOrderLine, defaultQuery, maxQuantity, specName,
  type ManualEntry, type OrderLine, type Product, type Query, type Spec,
} from './model';
import '@/pages/store-bundles/editor/editor.css';
import '@/pages/store-bundles/editor/drag-selection.css';
import './cashier.css';

type DropZone = 'catalog' | 'selected';
type DragSource = { from: 'catalog'; spec: Spec } | { from: 'selected'; lineId: string };

const props = defineProps<{ context: string; attach: () => HTMLElement; closing: boolean }>();
const emit = defineEmits<{ exit: []; 'order-created': [] }>();

const query = ref(defaultQuery());
const order = ref<OrderLine[]>([]);
const manualOpen = ref(false);
const noteOpen = ref(false);
const orderNote = ref('');
const ownerField = ref<InstanceType<typeof OwnerField>>();
function loginOwner() {
  const { id, name } = getLoginUser();
  return { id: String(id), name };
}
const owner = ref(loginOwner());
const noteDraft = reactive({ text: '' });
const reviewOpen = ref(false);
const saving = ref(false);
const readingCatalog = ref(false);
const catalogError = ref('');
const searchProducts = ref<Product[]>([]);
const searchPairings = ref<Product[]>([]);
const selectedSearchProductId = ref<string | null>(null);
const dragging = ref<DragSource | null>(null);
const overZone = ref<DropZone | null>(null);
const catalogScroll = ref<HTMLElement | null>(null);
const catalogQuery = ref<InstanceType<typeof CatalogQuery> | null>(null);
let nextManualId = 1;
let catalogController: AbortController | undefined;
let pairingController: AbortController | undefined;
let submission: { draft: string; id: string } | undefined;
let active = true;

const orderSpecIds = computed(() => new Set(order.value.flatMap(({ specId }) => specId ? [specId] : [])));
const total = computed(() => order.value.reduce((sum, line) => sum + line.cents * line.quantity, 0));
const specsById = computed(() => new Map([...searchProducts.value, ...searchPairings.value].flatMap((product) =>
  product.specs.map((spec) => [spec.id, product] as const))));

onMounted(() => window.addEventListener('keydown', exitOnEscape, true));
onBeforeUnmount(() => {
  active = false;
  window.removeEventListener('keydown', exitOnEscape, true);
  catalogController?.abort();
  pairingController?.abort();
  for (const line of order.value) {
    if (saving.value) revokeImage(line);
    else discardLineImage(line);
  }
});

function exitOnEscape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.isComposing || event.repeat) return;
  if (props.closing || manualOpen.value || noteOpen.value || reviewOpen.value || dragging.value || saving.value) return;
  if (ownerField.value?.closePicker() || catalogQuery.value?.closeSuggestions()) return;
  event.preventDefault();
  emit('exit');
}

function canAddSpec(spec: Spec) {
  return maxQuantity(spec) > 0 && !orderSpecIds.value.has(spec.id);
}
function addSpec(spec: Spec) {
  if (!canAddSpec(spec)) return;
  const product = specsById.value.get(spec.id);
  if (product) order.value.push(catalogOrderLine(product, spec));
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
async function confirmOrder() {
  if (!reviewOpen.value || !order.value.length || saving.value || props.closing) return;
  if (!Number.isSafeInteger(total.value)) {
    adminFeedback.error('订单总价超出可保存范围');
    return;
  }
  const draft = JSON.stringify([owner.value.id, orderNote.value, order.value]);
  if (submission?.draft !== draft) submission = { draft, id: crypto.randomUUID() };
  saving.value = true;
  try {
    await createSalesOrder(props.context, submission.id, orderNote.value, order.value, owner.value.id);
    if (!active) return;
    reviewOpen.value = false;
    order.value.forEach(revokeImage);
    order.value = [];
    orderNote.value = '';
    owner.value = loginOwner();
    noteDraft.text = '';
    submission = undefined;
    clearDrag();
    void applySearch(defaultQuery());
    await nextTick();
    catalogQuery.value?.reset();
    adminFeedback.success('订单创建成功');
    emit('order-created');
  } catch (error) {
    if (active) adminFeedback.actionError({ action: '创建', target: '订单', error, fallback: '请稍后重试' });
  } finally {
    saving.value = false;
  }
}
function addManualEntry({ pictureUrl, ...entry }: ManualEntry) {
  order.value.push({
    ...entry,
    id: 'manual-' + nextManualId++,
    quantity: 1,
    quantityLimit: 2_147_483_647,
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
  const line = order.value.find((item) => item.id === id);
  if (line) discardLineImage(line);
  order.value = order.value.filter((item) => item.id !== id);
}

function revokeImage(line: OrderLine) {
  if ('url' in line.picture && line.picture.url.startsWith('blob:')) URL.revokeObjectURL(line.picture.url);
}

function discardLineImage(line: OrderLine) {
  if ('url' in line.picture && line.imageId != null) {
    discardCashierImage(props.context, { imageId: line.imageId, pictureUrl: line.picture.url });
  }
}
function scrollCatalogToTop() {
  if (catalogScroll.value) catalogScroll.value.scrollTop = 0;
}
async function selectSearchProduct(id: string) {
  pairingController?.abort();
  const controller = new AbortController();
  pairingController = controller;
  selectedSearchProductId.value = id;
  searchPairings.value = [];
  try {
    const result = await searchCashierCatalog(props.context, { product: id }, controller.signal);
    if (controller.signal.aborted) return;
    searchPairings.value = result.pairings;
    await nextTick();
    catalogScroll.value?.querySelector('#catalog-pairing-heading')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } catch (error) {
    if (!controller.signal.aborted) adminFeedback.actionError({ action: '加载', target: '搭配套装', error });
  }
}
async function applySearch(value: Query) {
  catalogController?.abort();
  pairingController?.abort();
  catalogError.value = '';
  searchProducts.value = [];
  searchPairings.value = [];
  query.value = value;
  selectedSearchProductId.value = null;
  scrollCatalogToTop();
  readingCatalog.value = !!value.keyword;
  if (!value.keyword) return;
  const controller = new AbortController();
  catalogController = controller;
  try {
    const data = await searchCashierCatalog(props.context,
      value.productId ? { product: value.productId } : { keyword: value.keyword }, controller.signal);
    if (controller.signal.aborted) return;
    searchProducts.value = data.products;
    searchPairings.value = data.pairings;
    if (value.productId) selectedSearchProductId.value = data.products[0]?.id ?? null;
    else {
      const exact = data.products.filter((product) => product.displayId === value.keyword);
      if (exact.length === 1) void selectSearchProduct(exact[0]!.id);
    }
  } catch (error) {
    if (!controller.signal.aborted) catalogError.value = error instanceof Error ? error.message : '商品查询失败';
  } finally {
    if (!controller.signal.aborted) readingCatalog.value = false;
  }
}
function startCatalogDrag(event: DragEvent, spec: Spec) {
  const product = specsById.value.get(spec.id);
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
