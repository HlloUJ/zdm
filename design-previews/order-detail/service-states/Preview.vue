<script setup lang="ts">
import { ref } from 'vue';
import type { SalesOrder, SalesOrderLine, ServiceStatus } from '@/services/storeSalesOrders';
import { adminFeedback } from '@/components/foundation';
import SalesOrderDetail from '@/pages/order/sales/detail/SalesOrderDetail.vue';
import SalesOrderGoods from '@/pages/order/sales/SalesOrderGoods.vue';
import Shell from '../Shell.vue';

const services: [string, ServiceStatus, string, number][] = [
  ['餐桌安装', 'not_started', '单次上门安装', 100],
  ['台面安装', 'scheduling', '厨房台面 / 单次安装', 200],
  ['上门量尺', 'accepted', '全屋量尺 / 单次上门', 120],
  ['送货入户', 'in_progress', '市区配送 / 含搬运', 160],
  ['浴室柜安装', 'completed', '壁挂式 / 单次安装', 180],
];
const lines = services.map(([name, serviceStatus, specification, price], i): SalesOrderLine => ({
  id: String(i + 1), sku: String(299264433981 + i), name, specification,
  sourceType: 'service', serviceStatus, manualEntry: false, customized: false,
  unit: '次', imageUrl: null, price, amount: price, quantity: 1, cancelled: 0,
  shipped: i >= 2 ? 1 : 0, pending: i < 2 ? 1 : 0,
}));
const order: SalesOrder = {
  id: 'demo', number: 'XS1797471183343', status: 'confirmed', customerName: '林女士', phone: '138****5526',
  ownerName: '小乔', creator: '赵云', createdAt: '2026-12-17T09:33:00',
  total: 760, received: 300, outstanding: 460, refund: 0, quantity: 5, shipped: 3, pending: 2, warnings: [], lines,
};
const showList = ref(location.hash === '#list');
async function copy() {
  try {
    await navigator.clipboard.writeText(order.number);
    await adminFeedback.success('订单号已复制');
  } catch {
    await adminFeedback.error('复制失败，请重试');
  }
}
</script>

<template>
  <Shell>
    <template #review>
      <div class="tools">
        <strong>服务状态 · 静态示例</strong>
        <t-button size="small" variant="outline" @click="showList = !showList">
          {{ showList ? '查看订单详情' : '查看列表进度条' }}
        </t-button>
      </div>
    </template>
    <t-card v-if="showList" :title="order.number" :bordered="false">
      <template #actions><t-button variant="text" theme="primary" @click="showList = false">详情</t-button></template>
      <SalesOrderGoods :lines="lines" />
    </t-card>
    <SalesOrderDetail v-else :order="order" :actions="[]" :warnings="[]" @back="showList = true" @copy="copy" />
  </Shell>
</template>
