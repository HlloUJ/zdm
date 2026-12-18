<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import type { TagProps } from 'tdesign-vue-next';
import { Icon } from 'tdesign-icons-vue-next';
import CopyIconButton from '@/components/CopyIconButton.vue';
import { AdminMediaPreviewDialog } from '@/components/foundation';
import { useSalesOrderImage } from '@/composables/useSalesOrderImage';
import defaultProductImage from '@/pages/store-services/default-image.png';
import {
  getStoreSalesOrderDetail,
  type SalesOrderDetail,
  type SalesOrder,
  type SalesOrderLine,
} from '@/services/storeSalesOrders';
import { statuses } from '../../status';
import { orderLineGroup } from '../lineOrder';
import OrderLinePhoto from '../OrderLinePhoto.vue';
import ClippedText from './ClippedText.vue';
import ProductTags from './ProductTags.vue';
import LogisticsTrace from './LogisticsTrace.vue';
import { exampleCases, exampleCustomRecords, exampleShipments } from './exampleRecords';

const props = defineProps<{
  order: SalesOrder;
  actions: { value: string; content?: string }[];
  warnings: string[];
}>();
const emit = defineEmits<{ back: []; copy: []; edit: [] }>();
const snapshot = shallowRef<SalesOrderDetail>();
const failed = ref(false);
const retry = ref(0);
watch(
  [() => props.order, retry],
  async ([order], _, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    snapshot.value = undefined;
    failed.value = false;
    try {
      const data = await getStoreSalesOrderDetail(order.id, order.status, controller.signal);
      if (controller.signal.aborted) return;
      if (data.id !== order.id) throw new Error('订单已变更');
      snapshot.value = data;
    } catch {
      if (!controller.signal.aborted) failed.value = true;
    }
  },
  { immediate: true },
);
const address = computed(() =>
  [snapshot.value?.deliveryRegion, snapshot.value?.deliveryDetail].filter(Boolean).join(' '),
);
const money = (n: number) =>
  '¥ ' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const group = (line: SalesOrderLine) => orderLineGroup(line.sourceType, line.manualEntry);
const goods = computed(() => [...props.order.lines].sort((a, b) => group(a) - group(b)));
const selected = ref(goods.value[0]?.id);
const item = computed(() => goods.value.find((p) => p.id === selected.value) ?? goods.value[0]);
const quantity = (line: SalesOrderLine) => line.quantity - line.cancelled;
const serviceState = { not_started: '未开始', accepted: '已接单', in_progress: '进行中', completed: '已完成' };
const photo = useSalesOrderImage(() => item.value?.imageUrl);
const preview = ref(false);
function move(index: number) {
  const next = goods.value[index];
  if (!next) return;
  selected.value = next.id;
  document.getElementById('line-' + next.id)?.focus();
}

const caseTags = {
  退货: { theme: 'warning' },
  换货: { theme: 'primary' },
  维修: { color: '#6941b8' },
} satisfies Record<string, Pick<TagProps, 'theme' | 'color'>>;
const summaries = computed(() => Object.fromEntries(goods.value.map((p) => [p.id, exampleCases(p)])));
const hasCases = computed(() => goods.value.some((p) => summaries.value[p.id].cases.length));
const hasReturns = computed(() => goods.value.some((p) => summaries.value[p.id].returned));
const current = computed(() => summaries.value[item.value.id]);
const customRecords = computed(() => exampleCustomRecords(item.value));
const shipments = computed(() => exampleShipments(item.value.shipped));
const detailTab = ref('after-sales');
const dialog = ref('');
const viewing = ref<{ id: string; state: string; time: string; info: string; quantity?: number }>();
watch(
  item,
  (line) => {
    preview.value = false;
    dialog.value = '';
    detailTab.value =
      line?.customized && !current.value.cases.length && customRecords.value.length ? 'custom' : 'after-sales';
  },
  { immediate: true },
);
function showRecord(title: string, record: typeof viewing.value) {
  viewing.value = record;
  dialog.value = title + '（示例）';
}
function onAction(option: { value?: unknown }) {
  const action = props.actions.find((a) => a.value === option.value);
  if (!action) return;
  if (action.value === 'edit') emit('edit');
  else {
    viewing.value = undefined;
    dialog.value = action.content || '更多操作';
  }
}
</script>
<template>
  <div class="sales-order-detail">
    <header class="bar panel row">
      <t-button theme="default" variant="text" @click="emit('back')"
        ><template #icon><Icon name="arrow-left" /></template>返回列表</t-button
      >
      <h1>
        <span>{{ order.number }}</span
        ><CopyIconButton :aria-label="'复制订单号 ' + order.number" title="复制订单号" @click="emit('copy')" />
      </h1>
      <t-tag theme="primary" variant="light">{{ statuses.find((s) => s.value === order.status)?.label }}</t-tag>
      <t-tag v-for="warning in warnings" :key="warning" theme="danger" variant="light">{{ warning }}</t-tag>
      <div class="push row" v-if="actions.length && snapshot">
        <t-dropdown :options="actions" trigger="click" :min-column-width="210" @click="onAction">
          <t-button theme="default" variant="text">更多操作 <Icon name="chevron-down" /></t-button>
        </t-dropdown>
      </div>
    </header>
    <t-alert v-if="failed" theme="error" message="订单详情加载失败，请重试或返回列表刷新。">
      <template #operation><t-link theme="primary" @click="retry++">重试</t-link></template>
    </t-alert>
    <t-loading v-else-if="!snapshot" text="加载中" />
    <template v-else>
      <section class="facts panel">
        <div class="people info-block">
          <div>
            <span>客户</span><b>{{ order.customerName || '—' }}</b
            >　{{ order.phone }}
          </div>
          <div>
            <span>收货人</span><b>{{ snapshot.recipientName || '—' }}</b
            >　{{ snapshot.recipientPhone }}
          </div>
          <div><span>收货地址</span><ClippedText :text="address || '—'" /></div>
        </div>
        <div class="owner info-block">
          <div>
            <span>负责人</span>{{ order.ownerName }} <span class="creator">创建人</span>{{ order.creator }}
          </div>
          <div><span>创建时间</span>{{ order.createdAt.replace('T', ' ').slice(0, 16) }}</div>
          <div><span>订单备注</span><ClippedText :text="snapshot.note || '—'" /></div>
        </div>
        <div class="funds">
          <div>
            <span>成交金额</span><b>{{ money(order.total) }}</b>
          </div>
          <div>
            <span>已收</span><b>{{ money(order.received) }}</b>
          </div>
          <div class="balance">
            <span>{{ order.refund ? '待退款' : '待收' }}</span
            ><b>{{ money(order.refund || order.outstanding) }}</b>
          </div>
        </div>
      </section>
      <div class="columns">
        <section class="panel catalog" :class="{ 'with-cases': hasCases, 'with-returns': hasReturns }">
          <div class="row title">
            <h2>商品清单</h2>
            <span class="sub">{{ goods.length }} 项，共 {{ order.quantity }} 件</span
            ><span v-if="hasCases" class="push sub">售后、已退数为示例</span>
          </div>
          <div class="line labels">
            <span>商品信息</span><span>发货进度</span><span v-if="hasCases">售后</span
            ><span v-if="hasReturns">已退数</span>
          </div>
          <div role="listbox" aria-label="商品清单" aria-controls="product-detail">
            <div
              v-for="(p, i) in goods"
              :key="p.id"
              :id="'line-' + p.id"
              class="line product"
              role="option"
              :aria-selected="p.id === selected"
              :tabindex="p.id === selected ? 0 : -1"
              @click="selected = p.id"
              @keydown.enter.prevent="selected = p.id"
              @keydown.space.prevent="selected = p.id"
              @keydown.down.prevent="move(i + 1)"
              @keydown.up.prevent="move(i - 1)"
              @keydown.home.prevent="move(0)"
              @keydown.end.prevent="move(goods.length - 1)"
            >
              <div class="intro">
                <OrderLinePhoto v-if="p.imageUrl" :src="p.imageUrl" :alt="p.name" /><img
                  v-else
                  :src="defaultProductImage"
                  alt=""
                />
                <div class="identity">
                  <div class="name"><ClippedText :text="p.name" /></div>
                  <div class="sub spec"><ClippedText :text="p.specification || '—'" /></div>
                  <ProductTags :product="p" />
                </div>
              </div>
              <span v-if="!quantity(p)" class="progress done">已取消</span
              ><span v-else-if="p.sourceType === 'service'" class="progress">{{
                serviceState[p.serviceStatus ?? 'not_started']
              }}</span>
              <span
                v-else-if="p.shipped"
                class="progress shipped"
                :aria-label="'已发 ' + p.shipped + ' 件，共 ' + quantity(p) + ' 件'"
                ><span class="sent-count">{{ p.shipped }}</span> / {{ quantity(p) }}</span
              >
              <span v-else class="progress unsent" :aria-label="'未发，共 ' + quantity(p) + ' 件'">未发</span>
              <div v-if="hasCases" class="case-count">
                <t-tooltip v-if="summaries[p.id].cases.length" placement="bottom" :delay="120" destroy-on-close>
                  <template #content>
                    <div class="sales-order-case-tip">
                      <strong>售后共 {{ summaries[p.id].cases.length }} 次</strong>
                      <div v-for="g in summaries[p.id].groups" :key="g.kind">
                        <span>{{ g.kind }}</span><span>{{ g.total }} 次</span
                        ><span>{{ g.pending ? g.pending + ' 次处理中' : '已完成' }}</span>
                      </div>
                    </div>
                  </template>
                  <span class="case-summary">{{ summaries[p.id].cases.length }} 次</span>
                </t-tooltip>
                <span v-else class="empty-count">—</span>
              </div>
              <span v-if="hasReturns" class="returned" :class="{ 'empty-count': !summaries[p.id].returned }">{{
                summaries[p.id].returned || '—'
              }}</span>
            </div>
          </div>
        </section>

        <section v-if="item" :key="item.id" id="product-detail" class="panel detail" aria-live="polite">
          <div class="title row"><h2>商品明细</h2></div>
          <div class="hero">
            <button
              :disabled="!photo"
              class="photo"
              :aria-label="'查看' + item.name + '大图'"
              @click="preview = true"
            >
              <img :src="photo || defaultProductImage" alt="" />
            </button>
            <div class="description">
              <h3><ClippedText :text="item.name" /></h3>
              <div><span>商品编号</span>{{ item.sku || '—' }}</div>
              <div class="detail-spec"><span>规格</span><ClippedText :text="item.specification || '—'" /></div>
              <ProductTags :product="item" />
            </div>
            <div class="totals">
              <div>
                <span>单价</span><b>{{ money(item.price) }}</b>
              </div>
              <div>
                <span>数量</span
                ><b
                  >{{ quantity(item) }}<span v-if="item.cancelled">（已取消 {{ item.cancelled }}）</span></b
                >
              </div>
              <div>
                <span>金额</span><strong>{{ money(item.amount) }}</strong>
              </div>
            </div>
          </div>
          <section v-if="item.sourceType === 'service'" class="block row">
            <h3>服务状态</h3>
            <span>{{ quantity(item) ? serviceState[item.serviceStatus ?? 'not_started'] : '已取消' }}</span>
          </section>
          <section v-else class="case-history" aria-label="商品业务记录">
            <t-tabs v-model="detailTab" :key="item.id">
              <template #action>
                <div class="case-meta">
                  <span v-if="detailTab === 'after-sales' && current.active" class="wait"
                    >{{ current.active }} 次处理中</span
                  ><span>示例数据</span>
                </div>
              </template>
              <t-tab-panel value="logistics" destroy-on-hide>
                <template #label><span class="case-label">物流</span></template>
                <t-empty v-if="!shipments.length" size="small" title="暂无物流信息" />
                <LogisticsTrace v-else :shipments="shipments" />
              </t-tab-panel>
              <t-tab-panel value="after-sales" destroy-on-hide>
                <template #label
                  ><span class="case-label">售后 ({{ current.cases.length }})</span></template
                >
                <t-empty v-if="!current.cases.length" size="small" title="暂无售后记录" />
                <div v-else class="case-line labels">
                  <span>售后单号</span><span>售后类型</span><span>数量</span><span>申请时间</span><span>状态</span
                  ><span>操作</span>
                </div>
                <div v-for="r in current.cases" :key="r.id" class="case-line case-row">
                  <span>{{ r.id }}</span>
                  <span class="case-kind">
                    <t-tag size="small" variant="light" v-bind="caseTags[r.kind]">{{ r.kind }}</t-tag>
                  </span>
                  <span>{{ r.quantity }} 件</span>
                  <span>2026-{{ r.time }}</span
                  ><span :class="r.tone === 'active' ? 'wait' : 'done'">{{ r.state }}</span>
                  <span
                    ><t-button theme="primary" variant="text" size="small" @click="showRecord('售后详情', r)"
                      >详情</t-button
                    ></span
                  >
                </div>
              </t-tab-panel>
              <t-tab-panel v-if="item.customized" value="custom" destroy-on-hide>
                <template #label><span class="case-label">定制</span></template>
                <div v-for="r in customRecords" :key="r.id" class="custom-record">
                  <div class="row">
                    <span class="custom-status" :class="r.tone">{{ r.state }}</span>
                    <span class="sub">更新于 2026-{{ r.time }}</span>
                    <t-button
                      class="push"
                      theme="primary"
                      variant="text"
                      size="small"
                      @click="showRecord('定制记录', r)"
                      >查看记录<Icon name="chevron-right"
                    /></t-button>
                  </div>
                  <div class="custom-note">{{ r.info }}</div>
                </div>
                <t-empty v-if="!customRecords.length" size="small" title="暂无定制记录" />
              </t-tab-panel>
            </t-tabs>
          </section>
        </section>
        <t-empty v-else title="暂无商品信息" /></div
    ></template>
  </div>
  <AdminMediaPreviewDialog v-if="item" v-model:visible="preview" :header="item.name" @close="preview = false">
    <img v-if="preview && photo" :src="photo" :alt="item.name" />
  </AdminMediaPreviewDialog>
  <t-dialog :visible="!!dialog" :header="dialog" :footer="false" width="560px" @close="dialog = ''">
    <div class="sales-order-record">
      <template v-if="viewing">
        <strong>{{ viewing.state }}</strong><span>{{ viewing.time }}</span>
        <div>{{ viewing.id }}</div>
        <div>{{ viewing.info }}</div>
        <div>{{ item.name }}　× {{ viewing.quantity ?? quantity(item) }}</div>
      </template>
      <template v-else>{{ order.number }}　此操作暂未接入，未提交业务数据。</template>
      <t-button theme="default" @click="dialog = ''">关闭</t-button>
    </div>
  </t-dialog>
</template>
<style src="./detail.css"></style>
