<template>
  <div class="ds-workspace" data-plan="01" data-editor-revision="26">
    <section
      class="ds-pane ds-catalog-pane"
      data-zone="A"
      aria-labelledby="ds-catalog-title"
      :class="{ 'ds-drop-active': over === 'A' }"
      @dragover="allowDrop($event, 'A')"
      @dragleave="leave($event, 'A')"
      @drop="drop($event, 'A')"
    >
      <header class="ds-pane-head">
        <h3 id="ds-catalog-title">待选商品</h3>
      </header>
      <CatalogSearch
        :filters="filters"
        :store-category-trees="trees"
        :products="products"
        :show-stock-filter="editing"
        @search="applyFilters"
      />
      <div class="ds-drop-surface">
        <div ref="catalogScroll" class="ds-scroll ds-catalog-scroll" tabindex="0" aria-labelledby="ds-catalog-title">
          <div v-if="filteredProducts.length" class="ds-cards">
            <article
              v-for="product in filteredProducts"
              :key="product.id"
              class="ds-card"
              :data-product="product.id"
              :class="{ 'ds-viewable': isStockProduct(product) }"
              :draggable="canPick(product)"
              :aria-keyshortcuts="product.kind === '服务' && canPick(product) ? 'Enter' : undefined"
              @keydown.enter="product.kind === '服务' && $emit('add', product)"
              @click="viewProduct(product)"
              @dragstart="start($event, 'A', product)"
              @dragend="finish"
            >
              <OrderProduct :product="product" large two-line-title secondary="store-category" />
              <div class="ds-card-tags">
                <t-tag v-if="product.sourceStatus === '已售完'" theme="warning" variant="light" size="small"
                  >已售完</t-tag
                >
                <t-tag v-if="selected.has(product.id)" class="ds-picked" theme="primary" variant="light" size="small"
                  >已挑选</t-tag
                >
              </div>
              <div class="ds-card-foot"><ProductUnitPrice class="ds-card-price" :product="product" /></div>
            </article>
          </div>
          <t-empty v-else description="暂无商品" />
        </div>
      </div>
    </section>

    <section
      class="ds-pane ds-members-pane"
      data-zone="B"
      data-form-field
      aria-labelledby="ds-members-title"
      :aria-invalid="errorMessage ? true : undefined"
      :aria-describedby="errorMessage ? 'ds-members-error' : undefined"
      :class="{ 'ds-drop-active': over === 'B' }"
      @dragover="allowDrop($event, 'B')"
      @dragleave="leave($event, 'B')"
      @drop="drop($event, 'B')"
    >
      <header class="ds-pane-head">
        <h3 id="ds-members-title">已选商品</h3>
        <span class="ds-caption" aria-live="polite">{{
          dragging?.from === 'A' && over === 'B' ? '松开即可加入' : members.length + ' 款'
        }}</span>
      </header>
      <div class="ds-drop-surface">
        <div v-if="members.length" class="ds-members ds-scroll" tabindex="0" aria-labelledby="ds-members-title">
          <t-table
            row-key="product.id"
            :data="members"
            :columns="memberColumns"
            :row-attributes="memberAttributes"
            table-layout="fixed"
            size="small"
          >
            <template #preview="{ row }">
              <div
                class="ds-pull"
                draggable="true"
                title="拖回待选商品区可移除"
                @dragstart="start($event, 'B', row.product)"
                @dragend="finish"
              >
                <DragMoveIcon class="ds-grip" aria-hidden="true" />
                <OrderProduct
                  :product="row.product"
                  member
                  part="thumbnail"
                  :class="{ 'ds-viewable': isStockProduct(row.product) }"
                  @click="viewProduct(row.product)"
                />
              </div>
            </template>
            <template #name="{ row }">
              <OrderProduct
                :product="row.product"
                member
                part="name"
                secondary="none"
                show-status-tags
                draggable="true"
                @detail="viewProduct"
                @dragstart="start($event, 'B', row.product)"
                @dragend="finish"
              />
            </template>
            <template #quantity="{ row }">
              <MemberQuantity
                :product="row.product"
                :model-value="row.quantity"
                fixed-stepper
                @update:model-value="(value) => $emit('quantity', row.product, value)"
              />
            </template>
          </t-table>
        </div>
        <div v-else class="ds-empty-drop">
          <DragMoveIcon aria-hidden="true" />
          <p>将商品卡片拖到这里</p>
        </div>
      </div>
      <p v-if="errorMessage" id="ds-members-error" class="bh-error" role="alert">{{ errorMessage }}</p>
    </section>

    <section class="ds-pane ds-receipt-pane" data-zone="C" aria-labelledby="ds-receipt-title">
      <header class="ds-pane-head"><h3 id="ds-receipt-title">价格明细</h3></header>
      <div ref="receipt" class="ds-receipt ds-scroll" :style="receiptStyle" tabindex="0" aria-labelledby="ds-receipt-title">
        <t-table
          row-key="id"
          :data="lines"
          :columns="receiptColumns"
          :foot-data="receiptFooter"
          :row-attributes="receiptAttributes"
          table-layout="auto"
          size="small"
          empty="挑选商品后显示明细"
        >
          <template #name="{ row }">
            <div class="ds-receipt-name">
              <span class="ds-receipt-name-measure" aria-hidden="true">{{ row.name }}</span>
              <ProductTitle :name="row.name" :clickable="false" fit-column />
            </div>
          </template>
          <template #unit="{ row }"><ProductUnitPrice :product="row.product" /></template>
          <template #quantityTotal>
            <output
              class="ds-total-quantity"
              :class="{ 'ds-total-empty': totalQuantity == null }"
              aria-label="数量合计"
              >{{ totalQuantity ?? '-' }}</output
            >
          </template>
          <template #priceTotal>
            <BundlePrice v-if="members.length && (validQuantities || missingPrice)" :members="members" />
            <span v-else class="ds-total-empty">-</span>
          </template>
        </t-table>
      </div>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { TableProps } from 'tdesign-vue-next';
import { DragMoveIcon } from 'tdesign-icons-vue-next';
import BundlePrice from '../BundlePrice.vue';
import ProductTitle from '../ProductTitle.vue';
import ProductUnitPrice from '../ProductUnitPrice.vue';
import { isStockProduct, money, total, unavailableState, type Member, type Product } from '../bundleModel';
import CatalogSearch from './CatalogSearch.vue';
import { defaultCatalogFilters, filterStoreProducts, type CatalogFilters } from './catalogFilters';
import MemberQuantity from './MemberQuantity.vue';
import OrderProduct from './OrderProduct.vue';
import { useReceiptColumns } from './receiptColumns';
import './drag-selection.css';

type Zone = 'A' | 'B';
const props = defineProps<{
  trees: Record<'finished' | 'accessory', import('@/services/storeSelectionCenter').CategoryNode[]>;
  products: Product[];
  members: Member[];
  selected: Set<string>;
  editing: boolean;
  validQuantities: boolean;
  errorMessage?: string;
}>();
const emit = defineEmits<{
  add: [product: Product];
  remove: [product: Product];
  quantity: [product: Product, value: number];
  detail: [product: Product];
}>();
const dragging = shallowRef<{ from: Zone; product: Product } | null>(null);
const over = ref<Zone | null>(null);
const catalogScroll = ref<HTMLElement | null>(null);
const receipt = ref<HTMLElement | null>(null);
const filters = shallowRef(defaultCatalogFilters());
const filteredProducts = computed(() =>
  filterStoreProducts(props.products, filters.value, props.editing ? props.selected : undefined),
);
function applyFilters(value: CatalogFilters) {
  filters.value = value;
  if (catalogScroll.value) catalogScroll.value.scrollTop = 0;
}
function viewProduct(product: Product) {
  if (isStockProduct(product)) emit('detail', product);
}
function canPick(product: Product) {
  return !props.selected.has(product.id) && !unavailableState(product);
}
function start(event: DragEvent, from: Zone, product: Product) {
  const transfer = event.dataTransfer;
  if (!transfer || (from === 'A' && !canPick(product))) {
    event.preventDefault();
    return;
  }
  dragging.value = { from, product };
  transfer.effectAllowed = from === 'A' ? 'copy' : 'move';
  transfer.setData('text/plain', product.id);
  const source = event.currentTarget as HTMLElement;
  const thumbnail = source.closest('[data-product], [data-member]')?.querySelector('.bo-thumb');
  const preview = document.createElement('div');
  preview.className = 'ds-drag-preview';
  preview.setAttribute('aria-hidden', 'true');
  if (thumbnail) preview.append(thumbnail.cloneNode(true));
  const label = document.createElement('span');
  label.className = 'ds-drag-name';
  label.textContent = product.name;
  preview.append(label);
  document.body.append(preview);
  transfer.setDragImage(preview, 10, 14);
  requestAnimationFrame(() => preview.remove());
}
function allowDrop(event: DragEvent, target: Zone) {
  if (!dragging.value || dragging.value.from === target || !event.dataTransfer) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = target === 'B' ? 'copy' : 'move';
  over.value = target;
}
function leave(event: DragEvent, zone: Zone) {
  const inside =
    event.currentTarget instanceof Element &&
    event.relatedTarget instanceof Node &&
    event.currentTarget.contains(event.relatedTarget);
  if (over.value === zone && !inside) over.value = null;
}
function finish() {
  dragging.value = null;
  over.value = null;
}
function drop(event: DragEvent, zone: Zone) {
  const source = dragging.value;
  if (!source || source.from === zone) return;
  event.preventDefault();
  if (zone === 'B') emit('add', source.product);
  else emit('remove', source.product);
  finish();
}
const memberColumns: TableProps<Member>['columns'] = [
  { colKey: 'preview', title: '', width: 62 },
  { colKey: 'name', title: '商品' },
  { colKey: 'quantity', title: '默认数量', width: 128 },
];
const memberAttributes = ({ row }: { row: Member }) => ({ 'data-member': row.product.id });
const receiptColumns: TableProps['columns'] = [
  { colKey: 'name', title: '商品名称' },
  { colKey: 'unit', title: '单价' },
  { colKey: 'quantity', title: '数量', foot: 'quantityTotal' },
  { colKey: 'subtotal', title: '小计', foot: 'priceTotal' },
];
const receiptFooter = [{ id: 'total', name: '套餐总价' }];
const receiptAttributes: TableProps['rowAttributes'] = ({ type, row }): Record<string, string> =>
  type === 'foot' ? { class: 'ds-receipt-total', 'aria-live': 'polite' } : { 'data-receipt-product': row.id };
const totalQuantity = computed(() =>
  props.members.length > 0 && props.validQuantities
    ? props.members.reduce((sum, member) => sum + member.quantity, 0)
    : null,
);
const missingPrice = computed(() => props.members.some((member) => !member.product.price));
const lines = computed(() =>
  props.members.map((member) => {
    const valid = Number.isInteger(member.quantity) && member.quantity > 0;
    const subtotal = valid ? total([member]) : null;
    return {
      id: member.product.id,
      name: member.product.name,
      product: member.product,
      quantity: valid ? member.quantity : '—',
      subtotal: subtotal ? money(subtotal) : '-',
    };
  }),
);
const receiptStyle = useReceiptColumns(receipt, () => [lines.value, totalQuantity.value, missingPrice.value]);
</script>
