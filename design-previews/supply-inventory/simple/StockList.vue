<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { AdminListPage, adminFeedback } from '@/components/foundation'
import AdminTopNav from './AdminTopNav.vue'
import AdminSideMenu from './AdminSideMenu.vue'
import Product from './Product.vue'
import ActionForm from './ActionForm.vue'
import { examples, count, type Sku, type Change } from './model'
import { pageFor } from './inventoryPages'

const products = ref(examples())
const page = shallowRef(pageFor(window.location.hash))
const searches = ref({ '#finished': '', '#parts': '' })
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
  const q = searches.value[page.value.path].trim().toLowerCase()
  return products.value.filter(p => p.kind === page.value.kind
    && [p.name, p.spec, p.id, p.kind].join(' ').toLowerCase().includes(q))
})
const columns = [
  { colKey: 'product', title: '商品信息', width: '32%' },
  { colKey: 'spec', title: '销售规格', width: '28%' },
  { colKey: 'total', title: '库存合计', width: '17%' },
  { colKey: 'operation', title: '操作', width: '23%' },
].map(col => ({ ...col, align: 'left' as const }))
const table = computed(() => ({
  data: rows.value, columns, rowKey: 'id', tableLayout: 'fixed' as const, hover: true,
}))
function finished(p: Sku, change: Change) {
  modal.value = null
  adminFeedback.success(p.name + change.action + '成功，库存合计 ' + count(p))
}
function reset() {
  products.value = examples()
  searches.value = { '#finished': '', '#parts': '' }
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
        <AdminListPage :table-props="table">
          <template #topContent>
            <div class="stock-tools">
              <div class="list-filters">
                <h1>{{page.label}}</h1>
                <div class="stock-lookup">
                  <t-input v-model="searches[page.path]" placeholder="请输入商品名称、规格、编号或类型" aria-label="搜索商品" clearable>
                    <template #prefix-icon><t-icon name="search" /></template>
                  </t-input>
                </div>
              </div>
              <div class="sample-tools">
                <span>模拟数据</span>
                <t-link href="#" theme="default" @click.prevent="resetting=true">
                  <template #prefix-icon><t-icon name="refresh" /></template>重置体验
                </t-link>
              </div>
            </div>
          </template>
          <template #product="{row}"><Product :p="row" /></template>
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
              <template #action><t-link theme="primary" href="#" @click.prevent="searches[page.path]=''">清空搜索</t-link></template>
            </t-empty>
          </template>
        </AdminListPage>
      </main>
    </div>
  </div>
  <ActionForm v-if="modal" v-bind="modal" @close="modal=null" @done="finished" />
  <t-dialog v-model:visible="resetting" placement="center" header="重置体验" confirm-btn="确认重置" @confirm="reset">
    将恢复成品现货和配件的示例库存，并清空本次体验的变动记录。
  </t-dialog>
</template>

<style scoped>
.list-filters, .list-actions {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: var(--td-comp-margin-l);
}
.list-filters { flex-wrap: wrap; gap: var(--td-comp-margin-xxl); }
.list-filters h1 { color: var(--td-text-color-primary); font: var(--td-font-title-large); }
.stock-lookup { width: 300px; max-width: 100%; }
@media (max-width: 1210px) {
  .list-filters { gap: var(--td-comp-margin-l); }
  .stock-lookup { width: 270px; }
  .list-actions { gap: var(--td-comp-margin-s); }
}
</style>
