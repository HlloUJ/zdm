<template>
  <aside class="order-panel order-panel--bundle" aria-label="当前订单">
    <section
      class="ds-pane ds-members-pane"
      :class="{ 'ds-drop-active': dropActive }"
      aria-labelledby="bundle-order-members"
      @dragover="$emit('drag-over', $event)"
      @dragleave="$emit('drag-leave', $event)"
      @drop="$emit('drop-spec', $event)"
    >
      <header class="ds-pane-head">
        <h3 id="bundle-order-members">已选商品</h3>
        <span class="ds-caption" aria-live="polite" data-order-count>{{ dropActive ? '松开即可加入' : lines.length + ' 项' }}</span>
      </header>
      <div class="ds-drop-surface">
        <div v-if="lines.length" class="ds-members ds-scroll" tabindex="0" aria-labelledby="bundle-order-members">
          <t-table
            :columns="columns"
            :data="lines"
            :row-attributes="rowAttributes"
            row-key="specId"
            size="small"
            table-layout="fixed"
          >
            <template #preview="{ row }">
              <div
                class="ds-pull"
                draggable="true"
                tabindex="0"
                :aria-label="'移除 ' + row.product.name + ' ' + specName(row.spec) + '，按 Delete 键'"
                title="拖回待选商品区可移除"
                @dragstart="$emit('drag-start', $event, row.spec)"
                @dragend="$emit('drag-end')"
                @keydown.delete.prevent="$emit('remove', row.specId)"
              >
                <DragMoveIcon class="ds-grip" aria-hidden="true" />
                <ProductPicture class="bo-thumb" :class="{ 'bo-thumb--service': row.product.kind === '服务' }" :picture="row.product.picture" />
              </div>
            </template>
            <template #name="{ row }">
              <div
                class="bo-copy cashier-member-copy"
                draggable="true"
                title="拖回待选商品区可移除"
                @dragstart="$emit('drag-start', $event, row.spec)"
                @dragend="$emit('drag-end')"
              >
                <span class="bo-name" :title="row.product.name">{{ row.product.name }}</span>
                <span class="bo-meta" :title="specName(row.spec)">{{ specName(row.spec) }}</span>
              </div>
              <t-button
                v-if="pairableSpecs.has(row.specId)"
                class="cashier-pairing-trigger"
                theme="primary"
                variant="text"
                size="small"
                :aria-expanded="pairingSource === row.specId"
                :aria-controls="pairingSource === row.specId ? 'catalog-pairing-results' : undefined"
                @click="$emit('pairing', row.specId)"
              >搭配商品</t-button>
            </template>
            <template #quantity="{ row }">
              <t-input-number
                :value="row.quantity"
                :min="1"
                :max="maxQuantity(row.spec)"
                :step="1"
                :decimal-places="0"
                :disabled="row.spec.stock === null"
                align="center"
                :aria-label="row.product.name + ' ' + specName(row.spec) + ' 数量'"
                @change="(value: string | number) => $emit('quantity', row.specId, value)"
              />
            </template>
          </t-table>
        </div>
        <div v-else class="ds-empty-drop">
          <DragMoveIcon aria-hidden="true" />
          <p>将规格卡片拖到这里</p>
        </div>
      </div>
    </section>

    <section class="ds-pane ds-receipt-pane" aria-labelledby="bundle-order-prices">
      <header class="ds-pane-head"><h3 id="bundle-order-prices">价格明细</h3></header>
      <div ref="receipt" class="ds-receipt ds-scroll" :style="receiptStyle" tabindex="0" aria-labelledby="bundle-order-prices">
        <PriceTable :lines="lines" :total="total" empty="挑选商品后显示明细" />
      </div>
    </section>
  </aside>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { DragMoveIcon } from 'tdesign-icons-vue-next';
import { useReceiptColumns } from '@/pages/store-bundles/editor/receiptColumns';
import PriceTable from './PriceTable.vue';
import ProductPicture from './ProductPicture.vue';
import { maxQuantity, specName, type OrderLine, type Spec } from './model';

const props = defineProps<{
  lines: OrderLine[];
  total: number;
  dropActive: boolean;
  pairableSpecs: ReadonlySet<string>;
  pairingSource: string | null;
}>();
defineEmits<{
  pairing: [id: string];
  remove: [id: string];
  quantity: [id: string, value: string | number];
  'drag-start': [event: DragEvent, spec: Spec];
  'drag-end': [];
  'drag-over': [event: DragEvent];
  'drag-leave': [event: DragEvent];
  'drop-spec': [event: DragEvent];
}>();

const columns = [
  { colKey: 'preview', title: '', width: 72 },
  { colKey: 'name', title: '商品' },
  { colKey: 'quantity', title: '数量', width: 128 },
];
const rowAttributes = ({ row }: { row: OrderLine }) => ({
  class: props.pairableSpecs.has(row.specId) ? 'cashier-order-line--pairable' : undefined,
  'data-order-spec': row.specId,
});
const receipt = ref<HTMLElement | null>(null);
const receiptStyle = useReceiptColumns(receipt, () => [props.lines, props.total]);
</script>
