<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, reactive, ref, shallowRef } from 'vue'
import { Text as TText, type PrimaryTableCol } from 'tdesign-vue-next'
import { buttonTheme } from '@/components/foundation/actions/buttonFunctions'
import { AdminListPage, adminFeedback, type FilterValues, type ListFilter } from '@/components/foundation'
import AdminTopNav from './AdminTopNav.vue'
import AdminSideMenu from './AdminSideMenu.vue'
import ProductIdCopy from '@/components/ProductIdCopy.vue'
import Product from './Product.vue'
import StockOperation from './StockOperation.vue'
import LocationReceipt from './LocationReceipt.vue'
import SplitReceiptDialog from '../receipt-split/ReceiptDialog.vue'
import ReceiptSites from './ReceiptSites.vue'
import { saveReceipt, saveReceipts, type Inbound } from './receive'
import StockDetail from './StockDetail.vue'
import type { Section } from './detailState'
import { describe, type Position } from './detail'
import { usePurchaseChange } from './purchaseChange'
import { canIssue, listIssueKey } from '../list-issue/issue'
import { listTransferKey } from '../list-transfer/registry'
import { listExamples } from './listData'
import { available, breakdown, count, locked, type Sku, type Change, type Operation } from './stock'
import { pageFor } from './inventoryPages'

const { purchase, canChange } = usePurchaseChange()
const listIssue = inject(listIssueKey, null)
const listTransfer = inject(listTransferKey, null)
const products = ref(listExamples())
const hash = ref(window.location.hash)
const page = computed(() => pageFor(hash.value.split('/')[0]))
const spec = computed(() => hash.value.split('/')[1])
const detailProduct = computed(() => products.value.find(p=>p.specId===spec.value && p.kind===page.value.kind))
// The last segment also accepts existing bookmarks with a layout number before the section.
const section = computed(() => hash.value.split('/').at(-1))
const detailHref = (p:Sku, current:Section='locations') => [page.value.path,p.specId,current].join('/')
let returnToList=false
let listOffset=0
function changeSection(current:Section) {
  if (detailProduct.value) window.location.replace(detailHref(detailProduct.value,current))
}
function closeDetail() {
  if (returnToList) window.history.back()
  else window.location.replace(page.value.path)
}
const newView = () => ({ draft: {} as FilterValues, applied: {} as FilterValues, current: 1, pageSize: 10 })
const views = reactive({ '#finished': newView(), '#parts': newView() })
const view = computed(() => views[page.value.path])
const filters: ListFilter[] = [
  { key: 'product', label: '商品', searchScope: '商品名称/商品ID/规格ID' },
]
const preview = new URLSearchParams(window.location.search)
// The original comparison page links explicitly to the five earlier dialogs.
const comparisonVariant = import.meta.env.COMPLETE_INVENTORY
  ? undefined
  : ['01','02','03','04','05'].find(id => id === preview.get('variant'))
type StockModal =
  | { p: Sku; action: '列表入库'; sample?: string }
  | { p: Sku; action: '列表出库'; example: boolean }
  | { p: Sku; action: '列表调拨'; example: boolean }
  | { p: Sku; action: Operation; position: Position }
const modal = shallowRef<StockModal | null>(null)
const resetting = ref(false)
function navigate() {
  const previous=detailProduct.value
  const oldPath=page.value.path
  hash.value=window.location.hash
  const current=detailProduct.value
  modal.value=null
  resetting.value=false
  openPurchaseSample()
  openListSample()
  if (current && !previous) {
    returnToList=oldPath===page.value.path
    listOffset=window.scrollY
  }
  const returning=previous && !current && returnToList && oldPath===page.value.path
  if (!current) returnToList=false
  nextTick(()=>{
    if (returning) {
      window.scrollTo(0,listOffset)
      document.querySelector<HTMLElement>('[data-detail="'+previous.specId+'"]')?.focus({preventScroll:true})
    } else window.scrollTo(0,0)
  })
}
window.addEventListener('hashchange', navigate)
onBeforeUnmount(() => window.removeEventListener('hashchange', navigate))

const rows = computed(() => {
  const q = String(view.value.applied.product ?? '').trim().toLowerCase()
  return products.value.filter(p => p.kind === page.value.kind
    && (!q || p.name.toLowerCase().includes(q) || p.productId.includes(q) || p.specId.includes(q)))
})
// Only links from the offline design comparison open a demo automatically.
const sample=preview.get('sample')
if(!detailProduct.value && sample && ['mixed','first','blank','address'].includes(sample)) {
  const p=sample==='first'?rows.value.find(item=>!count(item)):rows.value[0]
  if(p) modal.value={p,action:'列表入库',sample}
}
function issueAt(product: Sku, example = false) {
  if (listIssue && canIssue(product)) modal.value = { p: product, action: '列表出库', example }
}
function transferAt(product: Sku, example = false) {
  if (listTransfer && canIssue(product)) modal.value = { p: product, action: '列表调拨', example }
}
// A bookmarked example starts on a list, never in a product's detail view.
function openListSample() {
  const action = spec.value
  if (!action) return
  const open = listTransfer && ['transfer', 'transfer-mixed'].includes(action) ? transferAt :
    listIssue && ['issue', 'issue-mixed'].includes(action) ? issueAt : null
  if (!open) return
  const product = rows.value.find(canIssue)
  const mixed = action.endsWith('-mixed')
  window.history.replaceState(null, '', page.value.path)
  hash.value = window.location.hash
  if (product) open(product, mixed)
}
openListSample()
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
  { colKey: 'product', title: '商品信息', width: compact.value ? 156 : 244 },
  { colKey: 'spec', title: '销售规格', width: compact.value ? 120 : 184 },
  { colKey: 'total', title: '总库存', width: compact.value ? 62 : 74 },
  { colKey: 'locked', title: '锁定库存', width: compact.value ? 73 : 89 },
  { colKey: 'available', title: '可售库存', width: compact.value ? 73 : 89 },
  { colKey: 'operation', title: '操作', width: listTransfer ? (compact.value ? 184 : 196) : listIssue ? (compact.value ? 140 : 152) : (compact.value ? 96 : 104), fixed: 'right' },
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
function operateAt(p:Sku, action:Operation, position:Position) {
  if (action==='出库' && position.available<=0) return
  if (action==='购买变更' && !canChange(position)) return
  modal.value={p,action,position}
}
// A review link opens the very same row action as the card. Closing returns to the distribution.
function openPurchaseSample() {
  const key = section.value?.match(/^change-(\d+)$/)?.[1]
  const product = detailProduct.value
  if (!purchase || !product || !key) return
  const row = describe(product).positions.find(item => item.key === key)
  if (!row) return
  window.history.replaceState(null, '', detailHref(product))
  hash.value = window.location.hash
  operateAt(product, '购买变更', row)
}
openPurchaseSample()
function convert(amount: number, provider: string, note: string) {
  if (!purchase || modal.value?.action !== '购买变更') return
  const { p, position } = modal.value
  const change = purchase.save(p, position, amount, provider, note)
  if (change) finished(p, change)
}
function receive(receipt:Inbound | Inbound[]) {
  if (!modal.value || !['列表入库','入库'].includes(modal.value.action)) return
  const {p}=modal.value
  const change=Array.isArray(receipt)?saveReceipts(p,receipt):saveReceipt(p,receipt)
  if (change) finished(p,change)
}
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
        <template v-if="!detailProduct">
          <AdminListPage :key="page.path" v-model:filter-values="view.draft" :filters="filters" :table-props="table"
            @search="search" @reset="clearQuery" @page-change="changePage">
            <template #product="{row}"><Product :p="row" /></template>
            <template #spec="{row}">
              <div class="spec-name">{{row.spec}}</div>
              <div class="sku-code stock-id" :data-spec-id="row.specId">
                规格ID：<span class="stock-id-value">{{row.specId}}<ProductIdCopy kind="规格" :value="row.specId" /></span>
              </div>
            </template>
            <template #total="{row}">
              <t-tooltip :content="breakdown(row,'total')">
                <span class="stock-figure" :data-total="row.id">{{count(row)}}</span>
              </t-tooltip>
            </template>
            <template #locked="{row}">
              <t-tooltip :content="breakdown(row,'locked')">
                <span class="stock-figure" :data-locked="row.id">{{locked(row)}}</span>
              </t-tooltip>
            </template>
            <template #available="{row}">
              <t-tooltip :content="breakdown(row,'available')">
                <TText class="stock-figure" :theme="available(row) <= 0 ? 'warning' : undefined" :data-available="row.id">{{available(row)}}</TText>
              </t-tooltip>
            </template>
            <template #operation="{row}">
              <t-space :data-actions="row.id" :break-line="compact" class="list-actions">
                <t-link :theme="buttonTheme('view')" hover="color" :href="detailHref(row)" :data-detail="row.specId">详情</t-link>
                <t-link :theme="buttonTheme('edit')" hover="color" href="#" @click.prevent="modal={p:row,action:'列表入库'}">入库</t-link>
                <t-link v-if="listIssue" :theme="buttonTheme('edit')" hover="color" href="#"
                  :data-list-issue="row.specId" aria-haspopup="dialog" :disabled="!canIssue(row)"
                  :aria-disabled="!canIssue(row)" :title="canIssue(row) ? undefined : '暂无可出库库存'"
                  @click.prevent="issueAt(row)">出库</t-link>
                <t-link v-if="listTransfer" :theme="buttonTheme('edit')" hover="color" href="#"
                  :data-list-transfer="row.specId" aria-haspopup="dialog" :disabled="!canIssue(row)"
                  :aria-disabled="!canIssue(row)" :title="canIssue(row) ? undefined : '暂无可调拨库存'"
                  @click.prevent="transferAt(row)">调拨</t-link>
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
        </template>
        <StockDetail v-if="detailProduct" :key="detailProduct.specId" :section="section" :product="detailProduct" :back="page.path"
          @close="closeDetail" @change="changeSection" @operate="operateAt"/>
      </main>
    </div>
  </div>
  <template v-if="modal?.action==='列表入库'">
    <ReceiptSites v-if="comparisonVariant" :product="modal.p" :variant="comparisonVariant"
      :sample="modal.sample" @save="receive" @close="modal=null"/>
    <SplitReceiptDialog v-else :product="modal.p" :sample="modal.sample ?? 'blank'"
      @save="receive" @close="modal=null"/>
  </template>
  <component v-else-if="modal?.action==='列表出库'" :is="listIssue"
    :product="modal.p" :example="modal.example" @close="modal=null" @done="finished"/>
  <component v-else-if="modal?.action==='列表调拨'" :is="listTransfer"
    :product="modal.p" :example="modal.example" @close="modal=null"/>
  <LocationReceipt v-else-if="modal?.action==='入库'" :product="modal.p" :position="modal.position"
    @save="receive" @close="modal=null"/>
  <component v-else-if="modal?.action==='购买变更' && purchase" :is="purchase.dialog"
    :product="modal.p" :position="modal.position" @save="convert" @close="modal=null"/>
  <StockOperation v-else-if="modal" :action="modal.action" :p="modal.p" :position="modal.position"
    @close="modal=null" @done="finished"/>
  <t-dialog v-model:visible="resetting" close-on-overlay-click placement="center" header="重置体验" confirm-btn="确认重置" @confirm="reset">
    将恢复成品现货和配件的示例库存，并清空本次体验的变动记录。
  </t-dialog>
</template>

<style scoped>
.stock-page .list-actions { row-gap:var(--td-comp-margin-xs); white-space:nowrap; }
.stock-figure { cursor:help; }
.spec-name { word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance; }
.sample-tools { justify-content: flex-end; margin-top: var(--td-comp-margin-l); }
</style>
