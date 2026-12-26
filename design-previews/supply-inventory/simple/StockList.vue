<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, shallowRef } from 'vue'
import { Text as TText, type PrimaryTableCol } from 'tdesign-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { AdminListPage, adminFeedback, type FilterValues, type ListFilter } from '@/components/foundation'
import AdminTopNav from './AdminTopNav.vue'
import AdminSideMenu from './AdminSideMenu.vue'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import Product from './Product.vue'
import ActionForm from './ActionForm.vue'
import { listExamples } from './listData'
import { available, count, locked, type Sku, type Change } from './model'
import { pageFor } from './inventoryPages'

const products = ref(listExamples())
const page = shallowRef(pageFor(window.location.hash))
const newView = () => ({ draft: {} as FilterValues, applied: {} as FilterValues, current: 1, pageSize: 10 })
const views = reactive({ '#finished': newView(), '#parts': newView() })
const view = computed(() => views[page.value.path])
const filters: ListFilter[] = [
  { key: 'product', label: '商品', searchScope: '商品名称/商品ID/规格ID' },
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
  const q = String(view.value.applied.product ?? '').trim().toLowerCase()
  return products.value.filter(p => p.kind === page.value.kind
    && (!q || p.name.toLowerCase().includes(q) || p.productId.includes(q) || p.specId.includes(q)))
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
// Use the native small table only when the default columns would overflow the shell.
const narrow = window.matchMedia('(max-width: 1271px)')
const compact = ref(narrow.matches)
function resize() { compact.value = narrow.matches }
narrow.addEventListener('change', resize)
onBeforeUnmount(() => narrow.removeEventListener('change', resize))

const columns = computed<PrimaryTableCol[]>(() => [
  { colKey: 'product', title: '商品信息', width: compact.value ? 156 : 252 },
  { colKey: 'spec', title: '销售规格', width: compact.value ? 120 : 200 },
  { colKey: 'total', title: '总库存', width: compact.value ? 62 : 100 },
  { colKey: 'locked', title: '锁定库存', width: compact.value ? 73 : 108 },
  { colKey: 'available', title: '可售库存', width: compact.value ? 73 : 108 },
  { colKey: 'operation', title: '操作', width: compact.value ? 132 : 160, fixed: 'right' },
])
const table = computed(() => ({
  data: rows.value, columns: columns.value, size: compact.value ? 'small' as const : 'medium' as const,
  rowKey: 'specId', hover: true,
  verticalAlign: 'top' as const,
  // Keep the native table header below the admin shell's sticky navigation.
  headerAffixedTop: { offsetTop: 64 },
  pagination: { current: view.value.current, pageSize: view.value.pageSize,
    pageSizeOptions: [10, 20, 50], total: rows.value.length },
}))
function finished(p: Sku, change: Change) {
  modal.value = null
  adminFeedback.success(p.name + change.action + '成功，总库存 ' + count(p) + '，可售库存 ' + available(p))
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
            <div class="spec-name">{{row.spec}}</div>
            <div class="sku-code stock-id" :data-spec-id="row.specId">
              规格ID：<span class="stock-id-value">{{row.specId}}<ProductIdCopy kind="规格" :value="row.specId" /></span>
            </div>
          </template>
          <template #total="{row}"><span :data-total="row.id">{{count(row)}}</span></template>
          <template #locked="{row}"><span :data-locked="row.id">{{locked(row)}}</span></template>
          <template #available="{row}">
            <TText :theme="available(row) === 0 ? 'warning' : undefined" :data-available="row.id">{{available(row)}}</TText>
          </template>
          <template #operation="{row}">
            <t-space :data-actions="row.id">
              <t-tooltip content="列表确定后再设计详情页">
                <span><t-link :theme="buttonTheme('view')" disabled>详情</t-link></span>
              </t-tooltip>
              <t-link :theme="buttonTheme('edit')" href="#" @click.prevent="modal={p:row,action:'入库'}">入库</t-link>
              <t-link :theme="buttonTheme('edit')" href="#" :disabled="!available(row)" @click.prevent="modal={p:row,action:'出库'}">出库</t-link>
            </t-space>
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
.spec-name { word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance; }
.sample-tools { justify-content: flex-end; margin-top: var(--td-comp-margin-l); }
</style>
