<template>
  <div class="ds-workspace" data-plan="01" data-editor-revision="2">
    <section class="ds-pane ds-catalog-pane" data-zone="A" aria-labelledby="ds-catalog-title"
      :class="{ 'ds-drop-active': over === 'A' }" @dragover="allowDrop($event, 'A')" @dragleave="leave($event, 'A')" @drop="drop($event, 'A')">
      <header class="ds-pane-head">
        <div class="ds-title"><span class="ds-zone-label">A区</span><h3 id="ds-catalog-title">待选商品</h3></div>
        <t-input v-model="query" class="ds-search" clearable placeholder="搜索商品名称或 ID"><template #prefix-icon><SearchIcon /></template></t-input>
      </header>
      <div class="ds-catalog-tools">
        <t-radio-group v-model="category" aria-label="商品类型">
          <t-radio-button v-for="type in categories" :key="type" :value="type">{{ type }}</t-radio-button>
        </t-radio-group>
        <span class="ds-caption">{{ dragging?.from === 'B' ? '拖回此处可移除商品' : '拖入右侧清单，或点加号挑选' }}</span>
      </div>
      <div class="ds-scroll ds-catalog-scroll">
        <div v-if="products.length" class="ds-cards">
          <article v-for="product in products" :key="product.id" class="ds-card" :data-product="product.id"
            :class="{ 'ds-card--picked': selected.has(product.id) }" :draggable="!selected.has(product.id) && !unavailableState(product)"
            @dragstart="start($event, 'A', product)" @dragend="finish">
            <OrderProduct :product="product" large accessory-photos @detail="$emit('detail', $event)" />
            <t-tag v-if="selected.has(product.id)" class="ds-picked" theme="primary" variant="light" size="small">已挑选</t-tag>
            <div class="ds-card-foot">
              <span class="ds-card-price">{{ product.price ? money(product.price) : '缺价' }}</span>
              <t-button v-if="!selected.has(product.id)" shape="square" variant="outline" size="small"
                :disabled="!!unavailableState(product)" :aria-label="'挑选' + product.name" :title="'挑选' + product.name"
                @click="$emit('add', product)"><template #icon><AddIcon /></template></t-button>
            </div>
          </article>
        </div>
        <t-empty v-else description="暂无商品" />
      </div>
    </section>

    <section class="ds-pane ds-members-pane" data-zone="B" aria-labelledby="ds-members-title"
      :class="{ 'ds-drop-active': over === 'B' }" @dragover="allowDrop($event, 'B')" @dragleave="leave($event, 'B')" @drop="drop($event, 'B')">
      <header class="ds-pane-head">
        <div class="ds-title"><span class="ds-zone-label">B区</span><h3 id="ds-members-title">已选商品</h3></div>
        <span class="ds-caption" aria-live="polite">{{ dragging?.from === 'A' && over === 'B' ? '松开即可加入' : members.length + ' 款' }}</span>
      </header>
      <template v-if="members.length">
        <div class="ds-selection-columns ds-column-labels" aria-hidden="true"><span>商品</span><span>默认数量</span><span>操作</span></div>
        <ul class="ds-members ds-scroll">
          <li v-for="member in members" :key="member.product.id" class="ds-selection-columns ds-member" :data-member="member.product.id">
            <div class="ds-pull" draggable="true" title="拖回待选商品区可移除" @dragstart="start($event, 'B', member.product)" @dragend="finish">
              <DragMoveIcon class="ds-grip" aria-hidden="true" />
              <OrderProduct :product="member.product" accessory-photos secondary="none" @detail="$emit('detail', $event)" />
            </div>
            <div class="ds-quantity">
              <MemberQuantity :product="member.product" :model-value="member.quantity"
                @update:model-value="value => $emit('quantity', member.product, value)" />
            </div>
            <t-link theme="default" :aria-label="'移除' + member.product.name" @click="$emit('remove', member.product)">移除</t-link>
          </li>
        </ul>
      </template>
      <div v-else class="ds-empty-drop"><DragMoveIcon aria-hidden="true" /><p>将商品卡片拖到这里</p></div>
      <p v-if="errorMessage" class="bh-error" role="alert">{{ errorMessage }}</p>
    </section>

    <section class="ds-pane ds-receipt-pane" data-zone="C" aria-labelledby="ds-receipt-title">
      <header class="ds-pane-head"><div class="ds-title"><span class="ds-zone-label">C区</span><h3 id="ds-receipt-title">价格明细</h3></div></header>
      <div class="ds-receipt ds-scroll">
        <t-table row-key="id" :data="lines" :columns="receiptColumns" table-layout="fixed" size="small" empty="挑选商品后显示明细" />
      </div>
      <footer class="ds-receipt-total" aria-live="polite"><span>套餐总价</span>
        <BundlePrice v-if="members.length && validQuantities" :members="members" /><span v-else>—</span>
      </footer>
    </section>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue';
import type { TableProps } from 'tdesign-vue-next';
import { AddIcon, DragMoveIcon, SearchIcon } from 'tdesign-icons-vue-next';
import BundlePrice from '../BundlePrice.vue';
import { money, total, unavailableState, type Kind, type Member, type Product } from '../fixtures';
import MemberQuantity from './MemberQuantity.vue';
import OrderProduct from './OrderProduct.vue';
import './drag-selection.css';

type Zone = 'A' | 'B';
type Category = Kind | '全部';
const query = defineModel<string>('query', { required: true });
const category = defineModel<Category>('category', { required: true });
const props = defineProps<{
  categories: readonly Category[]; products: Product[]; members: Member[]; selected: Set<string>;
  validQuantities: boolean; errorMessage?: string;
}>();
const emit = defineEmits<{
  add: [product: Product]; remove: [product: Product]; quantity: [product: Product, value: number]; detail: [product: Product];
}>();
const dragging = shallowRef<{ from: Zone; product: Product } | null>(null);
const over = ref<Zone | null>(null);
function start(event: DragEvent, from: Zone, product: Product) {
  if (!event.dataTransfer || (from === 'A' && (props.selected.has(product.id) || unavailableState(product)))) {
    event.preventDefault();
    return;
  }
  dragging.value = { from, product };
  event.dataTransfer.effectAllowed = from === 'A' ? 'copy' : 'move';
  event.dataTransfer.setData('text/plain', product.id);
}
function allowDrop(event: DragEvent, target: Zone) {
  if (!dragging.value || dragging.value.from === target || !event.dataTransfer) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = target === 'B' ? 'copy' : 'move';
  over.value = target;
}
function leave(event: DragEvent, zone: Zone) {
  const inside = event.currentTarget instanceof Element && event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget);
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
const receiptColumns: TableProps['columns'] = [
  { colKey: 'name', title: '商品名称', minWidth: 92 },
  { colKey: 'unit', title: '单价', width: '26%', align: 'right' },
  { colKey: 'quantity', title: '数量', width: 48, align: 'center' },
  { colKey: 'subtotal', title: '小计', width: '27%', align: 'right' },
];
const lines = computed(() => props.members.map(member => {
  const valid = Number.isInteger(member.quantity) && member.quantity > 0;
  const subtotal = valid ? total([member]) : null;
  return { id: member.product.id, name: member.product.name, unit: member.product.price ? money(member.product.price) : '缺价',
    quantity: valid ? member.quantity : '—', subtotal: subtotal ? money(subtotal) : '—' };
}));
</script>
