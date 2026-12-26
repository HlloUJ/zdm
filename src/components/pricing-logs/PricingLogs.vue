<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { SearchIcon, RefreshIcon } from 'tdesign-icons-vue-next';
import type { PrimaryTableCol } from 'tdesign-vue-next';
import { AdminDialog, AdminPagination, adminFeedback, getSafeErrorMessage } from '@/components/foundation';
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { catalogPricingLogs, logMinute, pricingModules, type PricingLogRow, type PricingLogDetail, type PricingResource } from '@/services/catalogPricingLogs';
import { getLoginUser } from '@/services/auth';
import LogSubject from './LogSubject.vue';
import ItemDetail from './ItemDetail.vue';

const props = defineProps<{ resource: PricingResource }>();
const photos = ref<Record<number, string>>({});
const api = catalogPricingLogs(props.resource);
const title = pricingModules[props.resource].title;
const slab = props.resource === 'slabs';
const scope = slab ? '大板名称/商品ID/大板编号' : '商品名称/商品ID/规格ID';
const drawer = ref(false);
const loading = ref(false);
const filter = reactive({ keyword: '', operator: '', range: [] as string[] });
const page = ref(1), pageSize = ref(10), total = ref(0);
const rows = ref<PricingLogRow[]>([]);
const shown = computed(() => rows.value.map(row => ({ ...row, key: row.id + '-' + (row.skuId ?? row.productId) })));
const selected = ref<PricingLogDetail>();
const detailVisible = ref(false);
const detailLoading = ref(false);
const columns: PrimaryTableCol[] = [
  { colKey:'subject', title:slab ? '大板信息':'商品信息', minWidth:slab ? 252:224 },
  { colKey:'scope', title:slab ? '大板编号 / 尺寸':'规格信息', minWidth:186 },
  { colKey:'operatorName', title:'操作人', minWidth:98 },
  { colKey:'operatedAt', title:'操作时间', minWidth:180 },
  { colKey:'action', title:'操作', width:74, fixed:'right' },
];
const criteria = () => ({
  keyword: (filter.keyword || '').trim(), operatorName: (filter.operator || '').trim(),
  startDate: filter.range?.[0], endDate: filter.range?.[1],
});
let applied = criteria();
let listRequest = 0, detailRequest = 0;
function invalidate() {
  listRequest++;
  detailRequest++;
  rows.value = [];
  photos.value = {};
  total.value = 0;
  detailVisible.value = false;
  selected.value = undefined;
  loading.value = detailLoading.value = false;
}
async function load() {
  const current = ++listRequest;
  loading.value = true;
  try {
    const result = await api.list({ ...applied, page: page.value, pageSize: pageSize.value });
    if (current !== listRequest) return;
    rows.value = result.records;
    photos.value = result.photos ?? {};
    total.value = result.total;
  } catch (error) {
    if (current !== listRequest) return;
    rows.value = [];
    total.value = 0;
    adminFeedback.error(getSafeErrorMessage(error, '定价日志加载失败'));
  } finally {
    if (current === listRequest) loading.value = false;
  }
}
function query() {
  applied = criteria();
  page.value = 1;
  void load();
}
function reset() {
  Object.assign(filter, { keyword:'', operator:'', range:[] });
  query();
}
function changePage({current, pageSize: size}: {current: number; pageSize: number}) {
  page.value = size === pageSize.value ? current : 1;
  pageSize.value = size;
  void load();
}
async function openDetail(row: PricingLogRow) {
  const current = ++detailRequest;
  detailLoading.value = true;
  try {
    const detail = await api.detail(row);
    if (current !== detailRequest) return;
    selected.value = detail;
    detailVisible.value = true;
  } catch (error) {
    if (current === detailRequest) adminFeedback.error(getSafeErrorMessage(error, '操作详情加载失败'));
  } finally {
    if (current === detailRequest) detailLoading.value = false;
  }
}
watch(drawer, open => open ? reset() : invalidate());
watch(getLoginUser, () => { drawer.value = false; invalidate(); });
onBeforeUnmount(invalidate);
</script>

<template>
  <t-button variant="outline" :theme="buttonTheme('logs')" @click="drawer = true">操作日志</t-button>
  <t-drawer v-model:visible="drawer" attach="body" lazy :header="title+'操作日志'" size="min(1400px, 100%)" :footer="false"
    :close-on-esc-keydown="!detailVisible" :close-on-overlay-click="!detailVisible">
    <div v-if="drawer" class="log-body">
      <t-form class="zdm-admin-filter-form zdm-standard-query" data-query-layout="log" label-width="80px"
        :data="filter" colon>
        <div class="standard-query-row">
          <div class="operation-log-filters">
            <t-form-item :label="slab?'大板':'商品'">
              <t-input v-model="filter.keyword" clearable :placeholder="controlPlaceholder(scope,'input')"
                :data-query-search-scope="scope" @enter="query"/>
            </t-form-item>
            <t-form-item label="操作人">
              <t-input v-model="filter.operator" clearable placeholder="请输入操作人" @enter="query"/>
            </t-form-item>
            <t-form-item label="操作时间">
              <t-date-range-picker v-model="filter.range" clearable allow-input value-type="YYYY-MM-DD"
                :placeholder="['请选择开始日期','请选择结束日期']" />
            </t-form-item>
          </div>
          <div class="operation-log-filter-actions">
            <t-button :theme="buttonTheme('search')" :loading="loading" @click="query"><template #icon><SearchIcon/></template>查询</t-button>
            <t-button :theme="buttonTheme('reset')" variant="base" @click="reset"><template #icon><RefreshIcon/></template>重置</t-button>
          </div>
        </div>
      </t-form>
      <t-table row-key="key" :data="shown" :columns="columns" table-layout="auto" hover size="small"
        class="pricing-records" :loading="loading || detailLoading">
        <template #subject="{row}"><LogSubject :row="row" :photo="photos[row.productId]" /></template>
        <template #scope="{row}">
          <div>{{ slab ? row.serialNo || '—' : row.label || '未记录' }}</div>
          <div class="meta">{{ slab ? row.label || '尺寸未记录' : '规格ID ' + row.skuId }}</div>
        </template>
        <template #operatedAt="{row}">{{ logMinute(row.operatedAt) }}</template>
        <template #action="{row}">
          <t-link theme="primary" hover="color" @click="openDetail(row)">详情</t-link>
        </template>
        <template #empty>暂无符合条件的操作日志</template>
      </t-table>
      <AdminPagination :current="page" :page-size="pageSize" :total="total" @change="changePage" />
    </div>
  </t-drawer>
  <AdminDialog v-model:visible="detailVisible" attach="body" :header="title+'操作详情'" width="min(840px, 94vw)"
    :confirmation="{kind:'close',text:'关闭'}" confirm-function="close" :cancel-btn="null" @confirm="detailVisible=false">
    <ItemDetail v-if="selected" :row="selected" :photo="photos[selected.productId]" />
  </AdminDialog>
</template>

<style scoped>
.log-body {
  display:grid;
  grid-template-columns:minmax(0,1fr);
  gap:var(--td-comp-margin-xxl);
  font-variant-numeric:tabular-nums;
  min-width:0;
  color:var(--td-text-color-primary);
}
.meta { display:block; margin-top:2px; color:var(--td-text-color-secondary); font:var(--td-font-body-small); }
</style>
