<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue'
import { AdminListPage, adminFeedback, type FilterValues, type ListFilter } from '@/components/foundation'
import AdminTopNav from './AdminTopNav.vue'
import AdminSideMenu from './AdminSideMenu.vue'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import Product from './Product.vue'
import ActionForm from './ActionForm.vue'
import { listExamples } from './listData'
import { count, type Sku, type Change } from './model'
import { pageFor } from './inventoryPages'

const products = ref(listExamples())
const page = shallowRef(pageFor(window.location.hash))
const newView = () => ({ draft: {} as FilterValues, applied: {} as FilterValues, current: 1, pageSize: 10 })
const views = reactive({ '#finished': newView(), '#parts': newView() })
const view = computed(() => views[page.value.path])
const filters: ListFilter[] = [
  { key: 'product', label: '商品', searchScope: '商品名称/ID' },
  { key: 'spec', label: '规格', searchScope: '规格名称/ID' },
]
const modal = shallowRef<{ p: Sku; action: '入库' | '出库' } | null>(null)
const resetting = ref(false)
function navigate() {
  page.value = pageFor(window.location.hash)
  modal.value = null
  resetting.value = false
  window.scrollTo({ top: 0 })
}
window.addEventListener('hashchange', navigate)
onBeforeUnmount(() => window.removeEventListener('hashchange', navigate))

const rows = computed(() => {
  const { product, spec } = view.value.applied
  const match = (field: string | number | undefined, name: string, id: string) => {
    const q = String(field ?? '').trim().toLowerCase()
    return !q || name.toLowerCase().includes(q) || id.includes(q)
  }
  return products.value.filter(p => p.kind === page.value.kind
    && match(product, p.name, p.productId) && match(spec, p.spec, p.specId))
})
function search() {
  view.value.applied = { ...view.value.draft }
  view.value.current = 1
}
function clearQuery() {
  view.value.draft = {}
  search()
}
function changePage(info: {current: number; pageSize: number}) {
  const state = view.value
  state.current = info.pageSize === state.pageSize ? info.current : 1
  state.pageSize = info.pageSize
}
const columns = [
  { colKey: 'product', title: '商品信息', width: '32%' },
  { colKey: 'spec', title: '销售规格', width: '28%' },
  { colKey: 'total', title: '库存合计', width: '17%' },
  { colKey: 'operation', title: '操作', width: '23%' },
].map(col => ({ ...col, align: 'left' as const }))
const table = computed(() => ({
  data: rows.value, columns, rowKey: 'specId', tableLayout: 'fixed' as const, hover: true,
  // Reserve the query and pager area. Align the initial viewport with a complete row.
  maxHeight: 'var(--stock-view-height)',
  pagination: { current: view.value.current, pageSize: view.value.pageSize,
    pageSizeOptions: [10, 20, 50], total: rows.value.length },
}))
function finished(p: Sku, change: Change) {
  modal.value = null
  adminFeedback.success(p.name + change.action + '成功，库存合计 ' + count(p))
}
function reset() {
  products.value = listExamples()
  views['#finished'] = newView()
  views['#parts'] = newView()
  resetting.value = false
  window.scrollTo({ top: 0 })
}
</script>

<template>
  <div class="admin-layout">
    <AdminTopNav inert />
    <div class="admin-shell">
      <AdminSideMenu :active-menu="page.path" />
      <main class="page zdm-admin-responsive-page stock-page">
        <AdminListPage :key="page.path" v-model:filter-values="view.draft" :filters="filters" :table-props="table"
          @search="search" @reset="clearQuery" @page-change="changePage">
          <template #product="{row}"><Product :p="row" /></template>
          <template #spec="{row}">
            <div>{{row.spec}}</div>
            <div class="sku-code stock-id" :data-spec-id="row.specId">
              规格ID：<span class="stock-id-value">{{row.specId}}<ProductIdCopy kind="规格" :value="row.specId" /></span>
            </div>
          </template>
          <template #total="{row}"><span :data-total="row.id">{{count(row)}}</span></template>
          <template #operation="{row}">
            <div class="list-actions" :data-actions="row.id">
              <t-tooltip content="列表确定后再设计详情页">
                <span><t-link theme="primary" disabled>详情</t-link></span>
              </t-tooltip>
              <t-link theme="primary" href="#" @click.prevent="modal={p:row,action:'入库'}">入库</t-link>
              <t-link theme="primary" href="#" :disabled="!count(row)" @click.prevent="modal={p:row,action:'出库'}">出库</t-link>
            </div>
          </template>
          <template #empty>
            <t-empty description="没有找到对应商品">
              <template #action><t-link theme="primary" href="#" @click.prevent="clearQuery">清空查询条件</t-link></template>
            </t-empty>
          </template>
        </AdminListPage>
        <div class="sample-tools">
          <span>模拟数据</span>
          <t-link href="#" theme="default" @click.prevent="resetting=true">
            <template #prefix-icon><t-icon name="refresh" /></template>重置体验
          </t-link>
        </div>
      </main>
    </div>
  </div>
  <ActionForm v-if="modal" v-bind="modal" @close="modal=null" @done="finished" />
  <t-dialog v-model:visible="resetting" placement="center" header="重置体验" confirm-btn="确认重置" @confirm="reset">
    将恢复成品现货和配件的示例库存，并清空本次体验的变动记录。
  </t-dialog>
</template>

<style scoped>
.stock-page { --stock-view-height: max(265px, calc(100vh - 337px)); }
@supports (height: round(down, 10px, 1px)) {
  /* The native header is 47px. Narrow rows use another line for each ID. */
  .stock-page {
    --row-height: 73px;
    --reserved-height: 384px;
    --stock-view-height: calc(47px + round(down, max(219px, 100vh - var(--reserved-height)), var(--row-height)));
  }
  @media (max-width: 1100px) {
    .stock-page { --row-height: 89px; }
  }
  @media (max-width: 991px) {
    .stock-page { --reserved-height: 466px; }
  }
}
.list-actions {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--td-comp-margin-l);
}
.sample-tools { justify-content: flex-end; margin-top: var(--td-comp-margin-l); }
@media (max-width: 1210px) {
  .list-actions { gap: var(--td-comp-margin-s); }
}
</style>
