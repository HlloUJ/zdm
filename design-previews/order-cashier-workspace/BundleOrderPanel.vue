<template>
  <aside class="order-panel order-panel--bundle" aria-label="当前订单">
    <section class="ds-pane ds-members-pane" aria-labelledby="bundle-order-members">
      <header class="ds-pane-head">
        <h3 id="bundle-order-members">已选商品</h3>
        <span class="ds-caption" aria-live="polite" data-order-count>{{ lines.length }} 项</span>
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
              <ProductPicture class="bo-thumb" :class="{ 'bo-thumb--service': row.product.kind === '服务' }" :picture="row.product.picture" />
            </template>
            <template #name="{ row }">
              <div class="bo-copy">
                <span class="bo-name">{{ row.product.name }}</span>
                <span class="bo-meta">{{ specName(row.spec) }}</span>
              </div>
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
            <template #remove="{ row }">
              <t-button
                theme="default"
                variant="text"
                shape="square"
                :aria-label="'移除 ' + row.product.name + ' ' + specName(row.spec)"
                @click="$emit('remove', row.specId)"
              ><template #icon><DeleteIcon /></template></t-button>
            </template>
          </t-table>
        </div>
        <div v-else class="ds-empty-drop">
          <AddCircleIcon aria-hidden="true" />
          <p>选择规格后显示已选商品</p>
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
import { AddCircleIcon, DeleteIcon } from 'tdesign-icons-vue-next';
import { useReceiptColumns } from '@/pages/store-bundles/editor/receiptColumns';
import PriceTable from './PriceTable.vue';
import ProductPicture from './ProductPicture.vue';
import { maxQuantity, specName, type OrderLine } from './model';

const props = defineProps<{ lines: OrderLine[]; total: number }>();
defineEmits<{ remove: [id: string]; quantity: [id: string, value: string | number] }>();

const columns = [
  { colKey: 'preview', title: '', width: 50 },
  { colKey: 'name', title: '商品' },
  { colKey: 'quantity', title: '数量', width: 128 },
  { colKey: 'remove', title: '操作', width: 56, align: 'center' as const },
];
const rowAttributes = ({ row }: { row: OrderLine }) => ({ 'data-order-spec': row.specId });
const receipt = ref<HTMLElement | null>(null);
const receiptStyle = useReceiptColumns(receipt, () => [props.lines, props.total]);
</script>
