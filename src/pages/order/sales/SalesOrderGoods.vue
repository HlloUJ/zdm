<template>
  <div class="goods-scroll" tabindex="0" aria-label="商品明细，可横向滚动">
    <t-table
      row-key="id"
      :data="lines"
      :columns="goodsColumns"
      :pagination="undefined"
      table-layout="fixed"
    >
      <template #product="{ row }"
        ><div class="order-product">
          <span
            v-if="row.imageUrl"
            class="order-product__preview"
            role="button"
            tabindex="0"
            :aria-label="`查看${row.name}大图`"
            @click="previewProduct(row)"
            @keydown.enter="previewProduct(row)"
            @keydown.space.prevent="previewProduct(row)"
          >
            <OrderLinePhoto class="order-product__image" :src="row.imageUrl" :alt="row.name" />
          </span>
          <img v-else class="order-product__image" :src="defaultProductImage" :alt="row.name" />
          <div class="order-product__text">
            <span class="order-product__name">{{ row.name }}</span>
            <div class="order-product__details">
              <t-tag v-if="row.manualEntry" class="order-product__manual" size="small" theme="warning" variant="light">手动添加</t-tag>
              <span v-else class="order-product__sku">{{ row.sku || '—' }}</span>
              <t-tag v-if="row.customized" size="small" theme="primary" variant="light">定制</t-tag>
            </div>
          </div>
        </div></template
      >
      <template #price="{ row }">{{ currency(row.price) }}</template>
      <template #quantity="{ row }"
        >{{ row.quantity - row.cancelled
        }}<span v-if="row.cancelled" class="order-product__cancelled"
          >（已取消 {{ row.cancelled }}）</span
        ></template
      >
      <template #amount="{ row }">{{ currency(row.amount) }}</template>
      <template #shipment="{ row }">已发 {{ row.shipped }} / 待发 {{ row.pending }}</template>
    </t-table>
    <div class="scroll-hint">横向滚动查看全部商品字段</div>
  </div>
  <AdminMediaPreviewDialog
    v-model:visible="previewVisible"
    :header="previewTitle"
    @close="previewVisible = false"
  >
    <img v-if="previewVisible && resolvedPreview" :src="resolvedPreview" :alt="previewTitle" />
  </AdminMediaPreviewDialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { AdminMediaPreviewDialog } from '@/components/foundation';
import { useSalesOrderImage } from '@/composables/useSalesOrderImage';
import defaultProductImage from '@/pages/store-services/default-image.png';
import type { SalesOrderLine } from '@/services/storeSalesOrders';
import OrderLinePhoto from './OrderLinePhoto.vue';

const props = defineProps<{ lines: SalesOrderLine[] }>();
const decimal = (value: number) =>
  value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const currency = (value: number) => `¥ ${decimal(value)}`;
const previewVisible = ref(false);
const previewUrl = ref('');
const resolvedPreview = useSalesOrderImage(() => previewVisible.value ? previewUrl.value : '');
const previewTitle = ref('');
watch(() => props.lines, () => {
  previewVisible.value = false;
  previewUrl.value = '';
});
function previewProduct(line: SalesOrderLine) {
  if (!line.imageUrl) return;
  previewUrl.value = line.imageUrl;
  previewTitle.value = line.name;
  previewVisible.value = true;
}
const goodsColumns = [
  { colKey: 'product', title: '商品信息', width: 320 },
  { colKey: 'specification', title: '规格', width: 180 },
  { colKey: 'price', title: '单价', width: 120 },
  { colKey: 'quantity', title: '购买数量', width: 90 },
  { colKey: 'amount', title: '金额', width: 120 },
  { colKey: 'shipment', title: '发货进度', width: 150 },
];
</script>

<style scoped>
.goods-scroll {
  min-width: 0;
  max-width: 100%;
  overflow-x: auto;
  overscroll-behavior-x: contain;
  container-type: inline-size;
  container-name: goods-table;
}
.goods-scroll :deep(.t-table) {
  min-width: 980px;
}
.order-product {
  display: flex;
  align-items: center;
  gap: var(--td-comp-margin-l);
}
.order-product__text {
  display: flex;
  flex-direction: column;
  gap: var(--td-comp-margin-xs);
  min-width: 0;
}
.order-product__details {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--td-comp-margin-s);
}
.order-product__manual.t-tag {
  color: var(--td-warning-color-7);
}
.order-product__sku {
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.order-product__name {
  font: var(--td-font-mark-medium);
}
.order-product__image {
  width: 88px;
  height: 64px;
  object-fit: contain;
  flex: none;
}
.order-product__preview {
  display: inline-flex;
  flex: none;
  cursor: pointer;
}
.order-product__cancelled {
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
.scroll-hint {
  display: none;
  padding-top: var(--td-comp-paddingTB-s);
  font: var(--td-font-body-small);
  color: var(--td-text-color-secondary);
}
@container goods-table (max-width: 979px) {
  .scroll-hint {
    display: block;
  }
}
</style>
