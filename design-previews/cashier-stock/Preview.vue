<template>
  <t-dialog
    visible mode="full-screen" :header="false" :footer="false" :close-btn="false"
    :close-on-esc-keydown="false" :close-on-overlay-click="false"
    aria-label="收银台" dialog-class-name="sales-cashier-dialog"
  >
    <main class="cashier" data-plan="01" aria-label="收银台">
      <header class="cashier-header">
        <h1 class="cashier-header__brand"><CashierBrand /></h1>
        <div class="cashier-header__actions">
          <t-button theme="default" variant="text" size="large">退出（或按ESC键）</t-button>
        </div>
      </header>
      <div class="cashier__body">
        <div class="ds-workspace cashier__bundle-workspace">
          <section
            class="ds-pane ds-catalog-pane" aria-label="待选商品"
            :class="{ 'ds-drop-active': overZone === 'catalog' }"
            @dragover="allowDrop($event, 'catalog')" @dragleave="leaveZone" @drop="drop($event, 'catalog')"
          >
            <div class="catalog-controls">
              <form class="catalog-query" role="search" aria-label="待选商品查询" @submit.prevent="search">
                <t-auto-complete
                  v-model="draft" :options="[]" placeholder="请输入商品名称/ID/服务"
                  :input-props="{ autocomplete: 'off', ariaLabel: '商品名称/ID/服务', maxlength: 200 }"
                  size="large" clearable @clear="keyword = ''" @enter="search"
                >
                  <template #prefix-icon><SearchIcon /></template>
                </t-auto-complete>
              </form>
            </div>
            <div class="ds-drop-surface">
              <div class="ds-scroll ds-catalog-scroll" tabindex="0" aria-label="待选商品列表">
                <section v-if="results.length" class="catalog-results" aria-label="查询结果">
                  <section v-for="product in results" :key="product.id"
                    class="catalog-result" :data-product="product.id" :aria-label="product.name">
                    <button
                      type="button" class="catalog-result__product" :aria-label="product.name"
                      :aria-pressed="selected === product.id" draggable="false"
                      @dragstart.prevent @click="selected = product.id"
                    >
                      <ProductPicture class="catalog-result__picture" :picture="product.picture" />
                      <span class="catalog-result__copy">
                        <span class="catalog-result__name">{{ product.name }}</span>
                        <span class="bo-meta">{{ product.displayId }} · {{ product.category }}</span>
                      </span>
                    </button>
                    <SpecCards
                      :specs="product.specs" :can-add-spec="canAdd" :order-spec-ids="orderSpecIds"
                      @add="add" @drag-start="dragSpec" @drag-end="clearDrag"
                    />
                  </section>
                </section>
                <div v-else-if="keyword" class="catalog-empty"><t-empty description="未找到可售商品" /></div>
                <div v-else class="catalog-empty">
                  <div class="catalog-search-start">
                    <SearchIcon aria-hidden="true" /><p>搜索后可直接将商品规格拖入已选商品</p>
                  </div>
                </div>
              </div>
            </div>
          </section>
          <BundleOrderPanel
            :lines="order" :total="total" :drop-active="overZone === 'selected'" :incoming="dragging?.from === 'catalog'"
            @quantity="setQuantity" @remove="remove" @customize="customize"
            @drag-start="dragLine" @drag-end="clearDrag" @drag-over="allowDrop($event, 'selected')"
            @drag-leave="leaveZone" @drop-spec="drop($event, 'selected')"
          />
        </div>
      </div>
    </main>
  </t-dialog>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { SearchIcon } from 'tdesign-icons-vue-next';
import CashierBrand from '@/pages/order/sales/CashierBrand.vue';
import ProductPicture from '@/pages/order/sales/cashier/ProductPicture.vue';
import { maxQuantity, type OrderLine, type Spec } from '@/pages/order/sales/cashier/model';
import SpecCards from './SpecCards.vue';
import BundleOrderPanel from './BundleOrderPanel.vue';
import { catalog, makeLine, sampleOrder } from './samples';

const keyword = ref('浴室柜');
const draft = ref(keyword.value);
const selected = ref('cabinet');
const order = ref(sampleOrder());
const orderSpecIds = computed(() => new Set(order.value.map(line => line.spec.id)));
const total = computed(() => order.value.reduce((sum, line) => sum + line.quantity * line.cents, 0));
const results = computed(() => keyword.value ? catalog.filter(product =>
  product.name.includes(keyword.value) || product.displayId.includes(keyword.value)) : []);

function search() {
  keyword.value = draft.value.trim();
  selected.value = '';
}
function canAdd(item: Spec) {
  return maxQuantity(item) > 0 && !orderSpecIds.value.has(item.id);
}
function add(item: Spec) {
  if (canAdd(item)) order.value.push(makeLine(item));
}
function remove(id: string) {
  order.value = order.value.filter(line => line.id !== id);
}
function setQuantity(id: string, value: string | number) {
  const line = order.value.find(line => line.id === id);
  const quantity = Number(value);
  if (!line || !Number.isSafeInteger(quantity) || quantity <= 0) return;
  if (!line.spec.allowOversell && line.quantity === line.spec.stock) return;
  line.quantity = Math.min(quantity, maxQuantity(line.spec));
}
function customize(id: string, value: boolean) {
  const line = order.value.find(line => line.id === id);
  if (line) line.customized = value;
}

type Zone = 'catalog' | 'selected';
type Drag = { from: 'catalog'; spec: Spec } | { from: 'selected'; id: string };
const dragging = ref<Drag | null>(null);
const overZone = ref<Zone | null>(null);
function dragSpec(event: DragEvent, spec: Spec) {
  if (!canAdd(spec) || !event.dataTransfer) return event.preventDefault();
  event.dataTransfer.effectAllowed = 'copy';
  event.dataTransfer.setData('text/plain', spec.id);
  dragging.value = { from: 'catalog', spec };
}
function dragLine(event: DragEvent, line: OrderLine) {
  if (!event.dataTransfer) return;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', line.id);
  dragging.value = { from: 'selected', id: line.id };
}
function allowDrop(event: DragEvent, zone: Zone) {
  if (!dragging.value || dragging.value.from === zone || !event.dataTransfer) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = zone === 'selected' ? 'copy' : 'move';
  overZone.value = zone;
}
function leaveZone(event: DragEvent) {
  if (!(event.currentTarget instanceof Element && event.relatedTarget instanceof Node
    && event.currentTarget.contains(event.relatedTarget))) overZone.value = null;
}
function clearDrag() {
  overZone.value = null;
  dragging.value = null;
}
function drop(event: DragEvent, zone: Zone) {
  const source = dragging.value;
  if (!source || source.from === zone) return;
  event.preventDefault();
  if (source.from === 'catalog') add(source.spec);
  else remove(source.id);
  clearDrag();
}
</script>
