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
          <span v-if="edit">编辑订单 {{ edit.number }}</span>
          <span v-else-if="copySource">复制开单</span>
          <t-button theme="default" variant="text" size="large" :disabled="saving" @click="emit('exit')">退出（或按ESC键）</t-button>
        </div>
      </header>

      <div class="cashier__body">
        <CheckoutPage v-if="started" v-show="reviewOpen" :context="context" :lines="order" :total="total"
          :edit="edit" :copy="copySource" :saving="saving" @back="reviewOpen = false" @confirm="confirmOrder" />
        <div v-show="!reviewOpen" class="ds-workspace cashier__bundle-workspace">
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
            :editing="!!edit"
            :issues="edit?.issues"
            :lines="order"
            :total="total"
            :checking="checking"
            :drop-active="overZone === 'selected'"
            :incoming="dragging?.from === 'catalog'"
            @quantity="setOrderQuantity"
            @customize="setCustomization"
            @remove="remove"
            @update="updateLine"
            @review="startReview"
            @manual-add="openManualDialog"
            @drag-start="startOrderDrag"
            @drag-end="clearDrag"
            @drag-over="allowDrop($event, 'selected')"
            @drag-leave="leaveDropZone($event, 'selected')"
            @drop-spec="dropSpec($event, 'selected')"
          />
        </div>
      </div>

      <t-dialog
        v-if="blocked"
        visible
        theme="danger"
        header="下单失败"
        placement="center"
        :cancel-btn="null"
        :close-btn="false"
        :close-on-esc-keydown="false"
        :close-on-overlay-click="false"
        :confirm-btn="{ content: '返回收银台', loading: checking }"
        @confirm="returnToCashier"
      >订单中的商品信息有更新，或存在不可售商品及服务，请返回收银台确认并处理。</t-dialog>
      <ManualEntryDialog
        v-model:visible="manualOpen"
        :selected-lines="order"
        :context="context"
        @add="addManualEntry"
      />
    </main>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import { adminFeedback } from '@/components/foundation';
import defaultProductImage from '@/pages/store-services/default-image.png';
import CashierBrand from '../CashierBrand.vue';
import BundleOrderPanel from './BundleOrderPanel.vue';
import CatalogQuery from './CatalogQuery.vue';
import CatalogSearchResults from './CatalogSearchResults.vue';
import ManualEntryDialog from './ManualEntryDialog.vue';
import CheckoutPage from './CheckoutPage.vue';
import type { Checkout, EditOrder } from './api';
import { OperationBlockedError } from '@/services/http';
import { checkSalesLines, createSalesOrder, updateSalesOrder, discardCashierImage, searchCashierCatalog } from './api';
import {
  catalogOrderLine, catalogPicture, defaultQuery, maxQuantity, quantityLocked, specName,
  type ManualEntry, type OrderLine, type Product, type Query, type Spec,
} from './model';
import '@/pages/store-bundles/editor/editor.css';
import '@/pages/store-bundles/editor/drag-selection.css';
import './cashier.css';

type DropZone = 'catalog' | 'selected';
type DragSource = { from: 'catalog'; spec: Spec } | { from: 'selected'; lineId: string };

const props = defineProps<{ context: string; edit?: EditOrder; copy?: EditOrder; attach: () => HTMLElement; closing: boolean }>();
const emit = defineEmits<{ exit: []; 'order-created': []; 'order-updated': [] }>();

const query = ref(defaultQuery());
const copySource = ref(props.copy);
const order = ref<OrderLine[]>((props.edit ?? copySource.value)?.lines.map(line => ({ ...line })) ?? []);
const manualOpen = ref(false);
const started = ref(!!props.edit?.issues?.length);
const reviewOpen = ref(started.value);
const saving = ref(false);
const checking = ref(false);
const blocked = ref(false);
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
  if (blocked.value || props.closing || manualOpen.value || dragging.value || saving.value) return;
  if (reviewOpen.value && document.querySelector('.cashier-checkout [data-open="true"]')) return;
  if (!reviewOpen.value && catalogQuery.value?.closeSuggestions()) return;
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
function applyIssue(line: OrderLine, issue: NonNullable<OrderLine['issue']>) {
  line.issue = issue;
  if (issue.available != null) {
    line.stock = issue.available;
    line.allowOversell = false;
    line.quantityLimit = Math.max(line.quantity, issue.available);
  }
}

async function checkSelected(notify = false) {
  checking.value = true;
  const lines = order.value.slice();
  const quantities = lines.map(line => line.quantity);
  try {
    const issues = await checkSalesLines(props.context, lines);
    // A late result must not admit a different basket into checkout.
    if (!active || props.closing || lines.length !== order.value.length
        || lines.some((line, i) => line !== order.value[i] || line.quantity !== quantities[i])) return false;
    for (const line of lines) {
      const issue = line.specId ? issues[line.specId]
        : line.manualEntry === false ? { reason: '该商品已彻底删除', available: null, deleted: true } : undefined;
      if (issue) applyIssue(line, issue);
      else delete line.issue;
    }
    const valid = !lines.some(line => line.issue);
    if (!valid && notify) adminFeedback.warning('商品信息有更新，请处理后再下单');
    return valid;
  } catch (error) {
    if (active) adminFeedback.actionError({ action: '校验', target: '已选商品', error });
    return false;
  } finally {
    checking.value = false;
  }
}
async function updateLine(id: string) {
  const line = order.value.find(item => item.id === id);
  if (checking.value || !line?.specId || !line.issue?.update || line.issue.available) return;
  checking.value = true;
  const quantity = line.quantity;
  try {
    const issues = await checkSalesLines(props.context, [line]);
    if (!active || props.closing || !order.value.includes(line) || line.quantity !== quantity) return;
    const issue = issues[line.specId];
    if (issue && (!issue.update || issue.available)) {
      applyIssue(line, issue);
      return;
    }
    const update = issue?.update;
    if (update) {
      line.cents = update.cents;
      if (line.kind !== '服务') {
        line.name = update.name;
        line.specification = update.specification;
        line.imageUrl = update.imageUrl;
        line.specImageUrl = update.specImageUrl;
        line.picture = catalogPicture(line);
        line.stock = update.stock;
        line.allowOversell = update.allowOversell;
        line.quantityLimit = update.allowOversell ? 2147483647 : update.stock ?? line.quantityLimit;
      }
    }
    delete line.issue;
  } catch (error) {
    if (active) adminFeedback.actionError({ action: '更新', target: '商品信息', error });
  } finally {
    checking.value = false;
  }
}
async function returnToCashier() {
  if (!blocked.value || checking.value) return;
  await checkSelected();
  if (!active) return;
  blocked.value = false;
  reviewOpen.value = false;
}
async function startReview() {
  if (checking.value || !order.value.length || order.value.some(line => line.issue)) return;
  catalogQuery.value?.closeSuggestions();
  if (!props.edit && !await checkSelected(true)) return;
  started.value = true;
  reviewOpen.value = true;
}
async function confirmOrder(checkout: Checkout) {
  if (blocked.value || !reviewOpen.value || !order.value.length || saving.value || props.closing) return;
  if (!Number.isSafeInteger(total.value)) {
    adminFeedback.error('订单总价超出可保存范围');
    return;
  }
  saving.value = true;
  try {
    if (props.edit) {
      await updateSalesOrder(props.context, props.edit, checkout, order.value);
      if (!active) return;
      order.value.forEach(revokeImage);
      order.value = [];
      adminFeedback.success('订单修改成功');
      emit('exit');
      emit('order-updated');
      return;
    }
    const draft = JSON.stringify([checkout, order.value]);
    if (submission?.draft !== draft) submission = { draft, id: crypto.randomUUID() };
    await createSalesOrder(props.context, submission.id, checkout, order.value, copySource.value?.id);
    if (!active) return;
    reviewOpen.value = false;
    order.value.forEach(revokeImage);
    order.value = [];
    started.value = false;
    copySource.value = undefined;
    submission = undefined;
    clearDrag();
    void applySearch(defaultQuery());
    await nextTick();
    catalogQuery.value?.reset();
    adminFeedback.success('订单创建成功');
    emit('order-created');
  } catch (error) {
    if (active && !props.edit && error instanceof OperationBlockedError) {
      blocked.value = true;
      return;
    }
    if (active) adminFeedback.actionError({ action: props.edit ? '修改' : '创建', target: '订单', error, fallback: '请稍后重试' });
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
  if (line && !quantityLocked(line) && Number.isSafeInteger(amount) && amount > 0) {
    line.quantity = Math.min(amount, line.quantityLimit ?? amount);
    if (line.issue?.available && line.quantity <= line.issue.available) {
      line.quantityLimit = line.issue.available;
      const update = line.issue.update;
      if (update) line.issue = { reason: update.reason, available: null, update };
      else delete line.issue;
    }
  }
}
function setCustomization(id: string, customized: boolean) {
  const line = order.value.find((item) => item.id === id);
  if (line && !line.issue) line.customized = customized;
}
function remove(id: string) {
  const line = order.value.find((item) => item.id === id);
  if (line) discardLineImage(line);
  if (line?.issue && line.specId && specsById.value.has(line.specId)) void applySearch(query.value);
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
